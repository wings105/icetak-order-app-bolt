-- Execute the installed functions against isolated fixtures. No real conversations
-- or customer jobs, triggers, senders or changes to operational settings.
begin;
create temp table qa_jobs (like customer_agent.jobs including defaults);
create temp table qa_control (like customer_agent.control including defaults);
create temp table qa_pauses (like customer_agent.pauses including defaults);
create unique index qa_pauses_pk on qa_pauses(conversation_id);
create temp table qa_handoffs (like customer_agent.handoffs including defaults);
create unique index qa_handoffs_pk on qa_handoffs(conversation_id);
create temp table qa_events (like customer_agent.events including defaults including identity);
create temp table qa_messages (like public.messages including defaults);
create temp table qa_conversations(id uuid,manual_replied_at timestamptz,archived boolean,metadata jsonb,customer_id uuid);
create temp table qa_customers(id uuid,display_name text);
create function pg_temp.qa_read(thread uuid,a text,b text,c integer,d integer) returns jsonb language sql as $$
 select jsonb_build_object('rows',jsonb_build_array(jsonb_build_object('id',thread,'revision',m.id::text||'@'||coalesce(m.updated_at,m.created_at)::text)))
 from qa_messages m where conversation_id=thread order by created_at desc limit 1
$$;
do $tests$
declare
 fn text; code text; tab text; th uuid:=gen_random_uuid(); mid uuid; j uuid; ticket jsonb; result jsonb;
 phase text; x jsonb; rev text;
begin
 foreach fn in array array['icetak_customer_agent','icetak_agent_handoff'] loop
   select pg_get_functiondef(('public.'||fn||'(text,jsonb,text)')::regprocedure) into code;
   foreach tab in array array['jobs','pauses','handoffs','events','control'] loop
     code:=replace(code,'customer_agent.'||tab,'pg_temp.qa_'||tab);
   end loop;
   code:=replace(replace(replace(code,'public.messages','pg_temp.qa_messages'),'public.conversations','pg_temp.qa_conversations'),'public.customers','pg_temp.qa_customers');
   code:=replace(replace(replace(code,'public.icetak_ai_inbox_read','pg_temp.qa_read'),'public.icetak_customer_agent','pg_temp.qa_agent'),'public.icetak_agent_handoff','pg_temp.qa_help');
   execute code;
 end loop;
 insert into qa_control(enabled,whatsapp,shopee) values(true,'auto','auto');
 insert into qa_customers values(th,'Test');insert into qa_conversations values(th,null,false,'{}',th);
 result:=jsonb_build_object('action','staff','reason','ask','ack','Sekejap ya, saya minta admin semak dulu 😊');
 foreach phase in array array['draft','blocked','sending','cooldown','uncertain','silent'] loop
   delete from qa_messages;
   update qa_control set whatsapp=case when phase='draft' then 'draft' else 'auto' end;
   if phase='uncertain' then update qa_handoffs set attempted_at=now()-interval '25 hours';end if;
   mid:=gen_random_uuid();j:=gen_random_uuid();
   insert into qa_messages(id,conversation_id,channel,direction,sender_type,message_type,status,source,provider_message_id,text_content)
     values(mid,th,'whatsapp','inbound','customer','text','received','customer',mid::text,'Test') returning id::text||'@'||coalesce(updated_at,created_at)::text into rev;
   insert into qa_jobs(id,conversation_id,message_id,channel,provider_key,revision,state,lease,due)
     values(j,th,mid,'whatsapp',mid::text,0,'working',mid,now()+interval '2 minutes');
   ticket:=jsonb_build_object('id',j,'lease',mid,'revision',rev,'result',case when phase='silent' then result-'ack' else result end,'ready',phase<>'blocked');
   if pg_temp.qa_help('hold',ticket||jsonb_build_object('lease',gen_random_uuid()))->>'error' is distinct from 'STALE_JOB' then raise exception 'lease';end if;
   x:=pg_temp.qa_help('hold',ticket);
   if (x->>'reserved')::boolean is distinct from (phase in ('sending','uncertain')) or
      x->>'status' is distinct from (case when phase='uncertain' then 'sending' else phase end) then raise exception 'unexpected %, %',phase,x;end if;
   if (exists(select from qa_pauses))<>(phase not in ('draft','silent')) then raise exception 'pause %',phase;end if;
   if pg_temp.qa_help('hold',ticket)->>'error' is distinct from 'STALE_JOB' then raise exception 'duplicate';end if;
   if pg_temp.qa_help('alerts')->>'total' is distinct from '1' or pg_temp.qa_help('waiting')#>>'{rows,0,job_id}' is distinct from j::text then raise exception 'queue';end if;
   if phase in ('sending','uncertain') then
     if pg_temp.qa_help('pause',jsonb_build_object('conversation_id',th,'job_id',j,'paused',false))->>'error' is distinct from 'IN_FLIGHT' then raise exception 'in flight';end if;
     x:=pg_temp.qa_help('hold_done',ticket||case when phase='sending' then '{"receipt":"test"}'::jsonb else '{}'::jsonb end);
     if x->>'status' is distinct from (case when phase='sending' then 'accepted' else 'uncertain' end) then raise exception 'receipt';end if;
     if pg_temp.qa_help('hold_done',ticket)->>'error' is distinct from 'STALE_JOB' then raise exception 'rewrite';end if;
   end if;
   if pg_temp.qa_help('pause',jsonb_build_object('conversation_id',th,'job_id',gen_random_uuid(),'paused',false))->>'error' is distinct from 'STALE_HANDOFF' then raise exception 'stale';end if;
   perform pg_temp.qa_help('pause',jsonb_build_object('conversation_id',th,'job_id',j,'paused',false));
   if pg_temp.qa_help('alerts')->>'total' is distinct from '0' or exists(select from qa_pauses) then raise exception 'resume';end if;
 end loop;
 x:=pg_temp.qa_help('set_models','{"chat":"gpt-6-luna","vision":"gpt-4.1-mini","version":0}');
 if x->>'version' is distinct from '1' or pg_temp.qa_help('set_models','{"version":0}')->>'error' is distinct from 'STALE_SETTINGS' then raise exception 'model version';end if;
end $tests$;
rollback;
