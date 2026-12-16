-- Unified Inbox only. Approval of a text message cannot reserve an order.
-- Expire only unsent Draft work. Preserve real sends, human pauses and receipts.
create or replace function customer_agent.expire_desk()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 with expired as (
   update customer_agent.jobs j set state='skipped',reason='NEW_MESSAGE',updated_at=clock_timestamp()
   from public.messages m where j.conversation_id=new.conversation_id and j.message_id=m.id
     and (m.created_at,m.id)<(new.created_at,new.id)
     and (j.state='draft' or (j.state='staff' and j.result->>'ackStatus'='draft'))
     and j.receipt is null and j.draft_id is null
   returning j.id
 )
 update customer_agent.handoffs h set resolved_at=clock_timestamp(),resolved_by='new-message'
 where h.conversation_id=new.conversation_id and h.resolved_at is null and h.job_id in (select id from expired);
 return new;
exception when others then
 raise warning 'expire_desk %',sqlstate;
 return new;
end $$;
revoke all on function customer_agent.expire_desk() from public,anon,authenticated;
create or replace trigger agent_expire_desk after insert on public.messages
 for each row when (not coalesce(new.is_history,false) and new.direction in ('inbound','outbound'))
 execute function customer_agent.expire_desk();

create or replace function public.icetak_agent_desk(p_action text,p_data jsonb,p_actor text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 cfg customer_agent.control; j customer_agent.jobs; m public.messages; c public.conversations;
 hand uuid; thread uuid; paused boolean; card jsonb; chat jsonb; flow jsonb:='{}';
 tag text; answer text; rec jsonb; stamp text; decision text; valid boolean;
begin
 if nullif(trim(p_actor),'') is null then raise exception 'Missing actor';end if;
 if p_action='settle' then
   -- A verified receipt may arrive after a new message or a settings change.
   update customer_agent.jobs set state=case when nullif(p_data->>'receipt','') is null then 'uncertain' else 'sent' end,
     receipt=nullif(p_data->>'receipt',''),reason=case when nullif(p_data->>'receipt','') is null then 'CHECK_RECEIPT' else 'STAFF_APPROVED' end,
     updated_at=clock_timestamp()
   where id=(p_data->>'job_id')::uuid and state='sending' and lease=(p_data->>'lease')::uuid
     and result->>'approvedBy'=p_actor returning * into j;
   if not found then return '{"error":"CHECK_RECEIPT"}';end if;
   if j.state='sent' then
     update customer_agent.handoffs set resolved_at=now(),resolved_by=p_actor where job_id=j.id and resolved_at is null;
   end if;
   return jsonb_build_object('state',j.state);
 end if;
 select * into strict cfg from customer_agent.control where singleton is true for share;
 if p_action='list' then
   select coalesce(jsonb_agg(x order by x.created_at desc),'[]') into rec from (
    select t.conversation_id,t.channel,t.created_at,u.display_name,
      case when t.state='skipped' then t.reason else t.state end kind
    from customer_agent.jobs t join public.conversations cv on cv.id=t.conversation_id
      join public.customers u on u.id=cv.customer_id
    where cfg.enabled and to_jsonb(cfg)->>t.channel='draft' and t.revision=cfg.revision
     and t.created_at>now()-interval '24 hours' and not cv.archived
     and (t.state in ('draft','failed','uncertain') or (t.state='staff' and t.result->>'ackStatus'='draft'
       and exists(select 1 from customer_agent.handoffs h where h.job_id=t.id and h.resolved_at is null))
       or (t.state='skipped' and t.reason in ('REVIEW_FLOW','SYSTEM_NOTICE')))
     and (cv.manual_replied_at is null or cv.manual_replied_at<t.created_at)
     and not exists(select 1 from customer_agent.pauses p where p.conversation_id=t.conversation_id)
     and t.message_id=(select mm.id from public.messages mm where mm.conversation_id=t.conversation_id order by mm.created_at desc,mm.id desc limit 1)
     order by t.created_at desc limit 200
   ) x;
   return jsonb_build_object('rows',rec);
 end if;
 thread:=(p_data->>'conversation_id')::uuid;
 select * into c from public.conversations where id=thread for no key update;
 if not found or c.channel not in ('whatsapp','shopee') then return '{"error":"CHAT_CHANGED"}';end if;
 select * into m from public.messages where conversation_id=thread order by created_at desc,id desc limit 1;
 select * into j from customer_agent.jobs where conversation_id=thread and message_id=m.id for update;
 select exists(select 1 from customer_agent.pauses where conversation_id=thread) into paused;
 select job_id into hand from customer_agent.handoffs where conversation_id=thread and resolved_at is null;
 if not cfg.enabled or to_jsonb(cfg)->>c.channel is distinct from 'draft' then return '{"inactive":true}';end if;
 stamp:=m.id::text||'@'||coalesce(m.updated_at,m.created_at)::text;
 valid:=coalesce(j.id is not null and j.revision=cfg.revision and j.channel=c.channel
   and m.direction='inbound' and m.sender_type='customer' and not coalesce(m.is_history,false)
   and not c.archived and (c.manual_replied_at is null or c.manual_replied_at<j.created_at)
   and j.created_at>now()-interval '24 hours' and j.receipt is null and j.draft_id is null
   and (j.state='draft' or (j.state='staff' and j.result->>'ackStatus'='draft' and hand=j.id)
     or (j.state='failed' and j.reason='CHECK_CONNECTION'))
   and (hand is null or hand=j.id) and not paused
   and (j.result->>'messageRevision' is null or j.result->>'messageRevision'=stamp)
   and not exists(select 1 from customer_agent.jobs z where z.conversation_id=thread and z.state in ('sending','creating','uncertain')
     and z.created_at>now()-interval '24 hours'),false);
 tag:=md5(jsonb_build_array(thread,c.channel,c.customer_id,c.external_customer_id,c.metadata->>'shop_id',
   cfg.revision,stamp,j.id,j.updated_at,j.state,paused,hand,
   (select jsonb_agg(jsonb_build_array(i.external_id,i.normalized_phone) order by i.id) from public.customer_identities i
      where i.customer_id=c.customer_id and i.channel=c.channel))::text);
 card:=jsonb_build_object('version',tag,'message_id',m.id,'channel',c.channel,'paused',paused,
   'state',case when j.revision=cfg.revision then j.state end,'reason',j.reason,'active',valid,
   'text',case when valid and j.result->>'action' in ('reply','staff') and not coalesce((j.result->>'buttons')::boolean,false)
      and j.result->'quote' is null then j.result->>'text' end,
   'source',j.result->>'source','teachable',valid and j.result->>'teachable'='true','channels',j.result->'channels');
 if p_action='view' then return card;end if;
 if tag is distinct from p_data->>'version' or m.id is distinct from (p_data->>'message_id')::uuid
    then return '{"error":"CHAT_CHANGED"}';end if;
 if p_action in ('takeover','resume') then
   if paused<>(p_action='resume') or j.state in ('sending','creating','uncertain') then return '{"error":"CHAT_CHANGED"}';end if;
   return public.icetak_agent_handoff('pause',jsonb_build_object('conversation_id',thread,'job_id',hand,'paused',p_action='takeover'),p_actor);
 end if;
 if not valid then return '{"error":"CHAT_CHANGED"}';end if;
 if p_action='context' then
   chat:=public.icetak_ai_inbox_read(thread,null,'',0,1)#>'{rows,0}';
   if chat->>'revision' is distinct from stamp then return '{"error":"CHAT_CHANGED"}';end if;
   if c.channel='whatsapp' then flow:=customer_agent.match_offer('read',j,chat,'{}',cfg.order_options);end if;
   if flow ? 'error' then return '{"error":"CHAT_CHANGED"}';end if;
   return card||jsonb_build_object('job_id',j.id,'conversation',chat,'flow',flow,'shop',c.metadata->>'shop_id',
     'wordingVersion',j.result->'wordingVersion','original',j.result);
 end if;
 if p_action='dismiss' then
   update customer_agent.jobs set state='skipped',reason='DISMISSED',updated_at=clock_timestamp() where id=j.id;
 elsif p_action='replace' then
   rec:=p_data->'result';
   if coalesce(rec->>'action','') not in ('reply','staff','ignore') then return '{"error":"MANUAL"}';end if;
   decision:=case rec->>'action' when 'reply' then 'draft' when 'staff' then 'staff' else 'skipped' end;
   update customer_agent.jobs set state=decision,result=rec||jsonb_build_object('ackStatus','draft','messageRevision',stamp),
     reason=rec->>'reason',updated_at=clock_timestamp() where id=j.id;
   if decision='staff' then
     insert into customer_agent.handoffs(conversation_id,job_id,opened_at) values(thread,j.id,now())
     on conflict(conversation_id) do update set job_id=excluded.job_id,opened_at=excluded.opened_at,resolved_at=null,resolved_by=null;
   end if;
 elsif p_action='reserve' then
   answer:=trim(p_data->>'text');
   if nullif(trim(card->>'text'),'') is null or nullif(answer,'') is null or length(answer)>2000
     or (c.channel='whatsapp' and coalesce(c.window_expires_at,c.last_inbound_at+interval '24 hours',now())<=now())
     then return '{"error":"MANUAL"}';end if;
   update customer_agent.jobs set state='sending',reason='STAFF_APPROVED',lease=gen_random_uuid(),
     result=(result-'ackStatus')||jsonb_build_object('approvedBy',p_actor,'text',answer),
     due=clock_timestamp()+interval '3 minutes',updated_at=clock_timestamp() where id=j.id returning * into j;
 else raise exception 'Unknown desk action';end if;
 if p_action='dismiss' or (p_action='replace' and decision<>'staff') then
   update customer_agent.handoffs set resolved_at=now(),resolved_by=p_actor where job_id=j.id and resolved_at is null;
 end if;
 insert into customer_agent.events(event,actor,details) values('desk_'||p_action,p_actor,jsonb_build_object('job',j.id,'previous',card->>'state'));
 return case when p_action='reserve' then jsonb_build_object('lease',j.lease,'job_id',j.id) else '{"ok":true}'::jsonb end;
end $$;
revoke all on function public.icetak_agent_desk(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.icetak_agent_desk(text,jsonb,text) to service_role;
