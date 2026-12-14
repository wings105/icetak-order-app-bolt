-- Never infer a button action from its title. Verify context and provider receipt.
alter table customer_agent.control add column order_options jsonb not null default
 '{"history":false,"buttons":false,"autoPay":false,"autoCash":false,"cashLimit":0,"intake":true}';
create function customer_agent.match_offer(p_action text,j customer_agent.jobs,chat jsonb,result jsonb,opts jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 prev customer_agent.jobs; m public.messages; outmsg public.messages; parent text; bid text; chosen text; ids jsonb; media jsonb;
begin
 select * into m from public.messages where id=j.message_id and direction='inbound' and sender_type='customer'
   and provider_message_id=j.provider_key and not coalesce(is_history,false) and status='received' and channel='whatsapp' and conversation_id=j.conversation_id;
 if not found then return '{"error":"BAD_INBOUND"}';end if;
 result:=result||jsonb_build_object('options',opts);
 bid:=m.raw_payload#>>'{data,raw,message,interactive,button_reply,id}';
 parent:=m.raw_payload#>>'{data,raw,message,context,id}';
 if bid is not null then result:=result||'{"choice":"invalid"}';end if;
 if opts->>'buttons' is distinct from 'true' or opts->>'intake' is distinct from 'true' then
   if p_action<>'read' then return '{"error":"DISABLED"}';end if;
   return result;
 end if;
 -- An offer must have been sent successfully. Never use a saved draft,
 -- an older revision, a copied title or a message from another recipient.
 select * into outmsg from public.messages where conversation_id=j.conversation_id and direction='outbound'
   order by created_at desc,id desc limit 1;
 select * into prev from customer_agent.jobs old_job where conversation_id=j.conversation_id and channel='whatsapp'
   and state='sent' and revision=j.revision and receipt=outmsg.provider_message_id
   and updated_at>now()-interval '2 hours' and old_job.result ? 'cart' order by updated_at desc limit 1;
 if not found or outmsg.source is distinct from 'external_webhook:icetak-automation' or outmsg.sender_type is distinct from 'system'
    or outmsg.status in ('failed','cancelled') or outmsg.created_at>=m.created_at or
    exists(select 1 from customer_agent.events e where event='pause' and e.details->>'conversation_id'=j.conversation_id::text and e.created_at>=prev.created_at)
 then
   if p_action<>'read' then return '{"error":"NO_OFFER"}';end if;
   return result;
 end if;
 result:=result||jsonb_build_object('cart',prev.result->'cart','offered',coalesce(prev.result->'buttons','false'));
 if bid is null and p_action='read' then return result;end if;
 select jsonb_agg(a) into ids from jsonb_array_elements(chat->'identities') a where a->>'channel'='whatsapp';
 if prev.result->>'buttons' is distinct from 'true' or prev.updated_at<now()-interval '15 minutes' or
    parent is distinct from prev.receipt or bid is null or bid not in ('ico:'||prev.id||':ok','ico:'||prev.id||':edit','ico:'||prev.id||':staff')
    or coalesce(jsonb_array_length(ids),0)<>1 or nullif(ids#>>'{0,phone}','') is null
    or regexp_replace(coalesce(outmsg.recipient_phone,''),'[^0-9]','','g')<>regexp_replace(ids#>>'{0,phone}','[^0-9]','','g')
    or (nullif(m.sender_phone,'') is not null and regexp_replace(m.sender_phone,'[^0-9]','','g')<>regexp_replace(ids#>>'{0,phone}','[^0-9]','','g'))
    or (nullif(m.sender_bsuid,'') is not null and nullif(outmsg.recipient_bsuid,'') is not null and m.sender_bsuid<>outmsg.recipient_bsuid)
    or exists(select 1 from public.messages t where t.conversation_id=j.conversation_id and
          (t.created_at,t.id)>(outmsg.created_at,outmsg.id) and t.id<>j.message_id)
 then
   if p_action<>'read' then return '{"error":"INVALID_BUTTON"}';end if;
   return result||'{"choice":"invalid"}';
 end if;
 chosen:=split_part(bid,':',3);
 if p_action='read' then return result||jsonb_build_object('choice',chosen);end if;
 if chosen<>'ok' or nullif(chat->>'revision','') is null or chat->>'revision' is distinct from j.result->>'acceptedRevision' then return '{"error":"STALE_BUTTON"}';end if;
 if p_action='receipt' then return '{"allowed":true}';end if;
 select coalesce(jsonb_agg(jsonb_build_object('message_id',t.id,'provider_message_id',t.provider_message_id,'type',t.message_type,
   'media_url',t.media_url,'created_at',t.created_at)),'[]') into media
 from public.messages t where t.conversation_id=j.conversation_id and t.direction='inbound' and t.sender_type='customer'
    and not coalesce(t.is_history,false) and t.status='received' and t.media_url is not null and t.message_type in ('image','document','file')
    and t.created_at>=(prev.result#>>'{cart,started}')::timestamptz and t.created_at<outmsg.created_at
    and t.id::text in (select item->>'media' from jsonb_array_elements(prev.result#>'{cart,items}') item);
 return jsonb_build_object('offer',jsonb_build_object('cart',prev.result->'cart','quote',prev.result->'quote'),
  'offer_id',prev.id,'options',opts,'choice',chosen,'message_id',m.id,'provider_key',m.provider_message_id,
  'at',m.created_at,'phone',ids#>>'{0,phone}','conversation_id',j.conversation_id,'media',media);
end $$;
revoke all on function customer_agent.match_offer(text,customer_agent.jobs,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function customer_agent.match_offer(text,customer_agent.jobs,jsonb,jsonb,jsonb) to service_role;
create function customer_agent.save_order_options(p_data jsonb,p_actor text)
returns jsonb language plpgsql security invoker set search_path='' as $
declare
 cfg customer_agent.control;
 opts jsonb;
begin
 select * into strict cfg from customer_agent.control for update;
 if cfg.revision is distinct from (p_data->>'revision')::int then return '{"error":"STALE_SETTINGS"}';end if;
 opts:=coalesce(p_data->'order_options',cfg.order_options);
 if jsonb_typeof(opts->'history') is distinct from 'boolean'
    or jsonb_typeof(opts->'buttons') is distinct from 'boolean'
    or jsonb_typeof(opts->'intake') is distinct from 'boolean'
    or jsonb_typeof(opts->'autoPay') is distinct from 'boolean'
    or jsonb_typeof(opts->'autoCash') is distinct from 'boolean'
    or jsonb_typeof(opts->'cashLimit') is distinct from 'number'
    or (opts->>'cashLimit')::numeric not between 0 and 5000
    or (opts->>'buttons'='true' and opts->>'intake'='false')
    or (opts->>'buttons'='false' and (opts->>'autoCash'='true' or opts->>'autoPay'='true'))
    or (opts->>'autoCash'='true' and (opts->>'cashLimit')::numeric<=0)
 then raise exception 'invalid order options';end if;
 update customer_agent.control set order_options=opts where revision=cfg.revision;
 return public.icetak_agent_media('save',p_data,p_actor);
end $;
revoke all on function customer_agent.save_order_options(jsonb,text) from public,anon,authenticated;
grant execute on function customer_agent.save_order_options(jsonb,text) to service_role;
create function public.icetak_agent_buttons(p_action text,p_data jsonb default '{}',p_actor text default 'worker')
returns jsonb language plpgsql security invoker set search_path='' as $
declare
 cfg customer_agent.control; j customer_agent.jobs; result jsonb; chat jsonb;
begin
 if p_action='save' then return customer_agent.save_order_options(p_data,p_actor);end if;
 select * into cfg from customer_agent.control;
 if p_action='read' then
   result:=public.icetak_customer_agent('read',p_data,p_actor);
   if result ? 'error' or result#>>'{conversation,channel}' is distinct from 'whatsapp' then return result;end if;
   chat:=result->'conversation';
 elsif p_action in ('accept','receipt') then
   result:='{}';
 else raise exception 'unexpected action';end if;
 select * into j from customer_agent.jobs where id=(p_data->>'id')::uuid and lease=(p_data->>'lease')::uuid
    and revision=cfg.revision and channel='whatsapp' and due>now() and ((p_action='read' and state='working') or (p_action<>'read' and state='creating')) for update;
 if not found or not cfg.enabled or cfg.whatsapp='off' then return '{"error":"STALE_JOB"}';end if;
 if p_action<>'read' then
   if cfg.whatsapp<>'auto' or j.result->>'action' is distinct from 'checkout' or
      exists(select 1 from customer_agent.pauses where conversation_id=j.conversation_id) or
      exists(select 1 from public.conversations where id=j.conversation_id and (archived or manual_replied_at>=j.created_at)) or
      j.message_id is distinct from (select id from public.messages where conversation_id=j.conversation_id order by created_at desc,id desc limit 1)
    then return '{"error":"STALE_JOB"}';end if;
   chat:=public.icetak_ai_inbox_read(j.conversation_id,null,'',0,1)#>'{rows,0}';
 end if;
 return customer_agent.match_offer(p_action,j,chat,result,cfg.order_options);
end $;
revoke all on function public.icetak_agent_buttons(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.icetak_agent_buttons(text,jsonb,text) to service_role;
