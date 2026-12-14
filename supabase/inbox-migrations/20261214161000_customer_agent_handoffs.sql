-- One staff queue entry per conversation. A failed or ambiguous send is
-- never retried automatically. No network call inside this transaction.
create table customer_agent.handoffs (
 conversation_id uuid primary key references public.conversations on delete cascade,
 job_id uuid not null references customer_agent.jobs on delete cascade,
 opened_at timestamptz not null default now(), resolved_at timestamptz,
 attempted_at timestamptz, resolved_by text
);
alter table customer_agent.handoffs enable row level security;
revoke all on customer_agent.handoffs from public,anon,authenticated;
grant select,insert,update on customer_agent.handoffs to service_role;
create index agent_open_handoffs on customer_agent.handoffs(opened_at) where resolved_at is null;

alter table customer_agent.control
 add column chat_model text check(chat_model in ('gpt-4.1-mini','gpt-6-luna')),
 add column vision_model text check(vision_model in ('gpt-4.1-mini','gpt-6-luna')),
 add column model_version integer not null default 0;

create function public.icetak_agent_handoff(p_action text,p_data jsonb default '{}',p_actor text default 'worker')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 cfg customer_agent.control; j customer_agent.jobs; h customer_agent.handoffs;
 thread uuid; r jsonb; res jsonb; automatic boolean; send_now boolean:=false;
 hold boolean; ack text; status_text text; receipt_id text; total_open int;
begin
 if p_action in ('alerts','waiting') then
   select count(*) into total_open from customer_agent.handoffs where resolved_at is null;
   if p_action='alerts' then return jsonb_build_object('total',total_open); end if;
   select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) into r from (
    select a.job_id,a.conversation_id,a.opened_at,b.channel,b.reason,b.result->>'ackStatus' as ack_status,
      b.result->>'ack' as acknowledgement, b.receipt, cu.display_name, pa.conversation_id is not null as paused,
      left(coalesce(m.text_content,m.caption,m.message_type),300) question
    from customer_agent.handoffs a join customer_agent.jobs b on b.id=a.job_id
     join public.messages m on m.id=b.message_id join public.conversations c on c.id=a.conversation_id
     join public.customers cu on cu.id=c.customer_id left join customer_agent.pauses pa on pa.conversation_id=a.conversation_id
    where a.resolved_at is null order by a.opened_at,a.conversation_id limit 30
    offset least(100000,greatest(0,coalesce((p_data->>'offset')::int,0)))
   ) q;
   return jsonb_build_object('total',total_open,'rows',r);
 end if;
 if p_action='models' then
   select * into strict cfg from customer_agent.control;
   return jsonb_build_object('chat',cfg.chat_model,'vision',cfg.vision_model,'version',cfg.model_version);
 end if;
 select * into strict cfg from customer_agent.control for update;
 if p_action='set_models' then
   if (p_data->>'version')::int is distinct from cfg.model_version then return '{"error":"STALE_SETTINGS"}';end if;
   if nullif(p_data->>'chat','') is null or nullif(p_data->>'vision','') is null then raise exception 'missing models';end if;
   update customer_agent.control set chat_model=p_data->>'chat',vision_model=p_data->>'vision',model_version=model_version+1 returning * into cfg;
   r:=jsonb_build_object('chat',cfg.chat_model,'vision',cfg.vision_model,'version',cfg.model_version);
   insert into customer_agent.events(event,actor,details) values('models',p_actor,r);
   return r;
 end if;
 if p_action='pause' then
   thread:=(p_data->>'conversation_id')::uuid;
   if p_data->'paused'='false'::jsonb then
     select * into h from customer_agent.handoffs where conversation_id=thread and resolved_at is null for update;
     if found then
       if h.job_id is distinct from (p_data->>'job_id')::uuid then return '{"error":"STALE_HANDOFF"}';end if;
       if h.attempted_at>now()-interval '3 minutes' and exists(select 1 from customer_agent.jobs
         where id=h.job_id and result->>'ackStatus'='sending') then return '{"error":"IN_FLIGHT"}';end if;
       update customer_agent.handoffs set resolved_at=now(),resolved_by=p_actor where conversation_id=thread;
     elsif p_data->>'job_id' is not null then return '{"error":"STALE_HANDOFF"}';end if;
   end if;
   return public.icetak_customer_agent('pause',p_data,p_actor);
 end if;
 select * into j from customer_agent.jobs where id=(p_data->>'id')::uuid for update;
 if not found or j.lease is null or j.lease is distinct from (p_data->>'lease')::uuid then return '{"error":"STALE_JOB"}';end if;
 thread:=j.conversation_id;
 if p_action='hold_done' then
   if j.state<>'staff' or j.result->>'ackStatus' is distinct from 'sending' then return '{"error":"STALE_JOB"}';end if;
   receipt_id:=nullif(trim(p_data->>'receipt'),'');
   status_text:=case when receipt_id is not null then 'accepted' else 'uncertain' end;
   update customer_agent.jobs set result=result||jsonb_build_object('ackStatus',status_text),
    receipt=receipt_id,updated_at=now() where id=j.id;
   return jsonb_build_object('status',status_text);
 end if;
 if p_action<>'hold' or j.state<>'working' or j.due<=now() then return '{"error":"STALE_JOB"}';end if;
 r:=public.icetak_customer_agent('read',p_data,p_actor);
 if r ? 'error' then return r;end if;
 if r#>>'{conversation,revision}' is null or r#>>'{conversation,revision}' is distinct from p_data->>'revision'
   or r#>>'{conversation,id}' is distinct from thread::text then
   return public.icetak_customer_agent('finish',p_data||'{"state":"staff","reason":"CHAT_CHANGED"}'::jsonb,p_actor);
 end if;
 automatic:=r->>'mode'='auto';
 res:=p_data->'result';
 if res->>'action' is distinct from 'staff' then raise exception 'invalid handoff';end if;
 ack:=res->>'ack';
 if ack is not null and ack not in ('Sekejap ya, saya minta admin semak dulu 😊','Let me ask our team to check this for you 😊') then raise exception 'invalid acknowledgement';end if;
 hold:=automatic and (ack is not null or res->'pause'='true'::jsonb);
 select * into h from customer_agent.handoffs where conversation_id=thread for update;
 status_text:=case when not automatic then 'draft' when ack is null then 'silent'
    when h.attempted_at>now()-interval '24 hours' then 'cooldown'
    when p_data->'ready'='true'::jsonb then 'sending' else 'blocked' end;
 send_now:=status_text='sending';
 if send_now then
   r:=public.icetak_customer_agent('reserve',p_data||jsonb_build_object('state','sending','result',jsonb_build_object('action','staff','text',ack)),p_actor);
   if r->>'reserved' is distinct from 'true' then return r;end if;
 end if;
 -- Before releasing the lock, record the attempt, surface the case, and
 -- pause the conversation. A lost response to this RPC cannot cause a retry.
 update customer_agent.jobs set state='staff',reason=res->>'reason',
     result=res||jsonb_build_object('ackStatus',status_text),updated_at=now() where id=j.id;
 insert into customer_agent.handoffs as existing(conversation_id,job_id,attempted_at)
    values(thread,j.id,case when send_now then now() end)
 on conflict(conversation_id) do update set job_id=excluded.job_id,
    opened_at=case when existing.resolved_at is null then existing.opened_at else now() end,
    attempted_at=coalesce(excluded.attempted_at,existing.attempted_at),resolved_at=null,resolved_by=null;
 if hold then
    perform public.icetak_customer_agent('pause',jsonb_build_object('conversation_id',thread,'paused',true),'Admin Pelanggan');
 end if;
 return jsonb_build_object('reserved',send_now,'status',status_text);
end $$;
revoke all on function public.icetak_agent_handoff(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.icetak_agent_handoff(text,jsonb,text) to service_role;

-- A Shopee acknowledgement is sent after the job has entered the staff queue.
-- Keep these replies excluded from human style learning as for normal sends.
create or replace function customer_agent.tag_seller() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from customer_agent.jobs j where j.id::text=new.raw_payload->>'send_request_id'
    and j.conversation_id=new.conversation_id and (j.state='sending' or
      (j.state='staff' and j.result->>'ackStatus' in ('sending','accepted','uncertain')))) then
   new.source:='icetak_api';
 end if;
 return new;
end $$;
revoke all on function customer_agent.tag_seller() from public,anon,authenticated;
