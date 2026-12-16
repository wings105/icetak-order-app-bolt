-- Run on Inbox. Only temporary fixtures. No live senders, schedules or settings.
begin;
set local statement_timeout='8s';
create temp table ds_jobs (like customer_agent.jobs including defaults including indexes);
create temp table ds_control (like customer_agent.control including defaults);
create temp table ds_pauses (like customer_agent.pauses including defaults including indexes);
create temp table ds_handoffs (like customer_agent.handoffs including defaults including indexes);
create temp table ds_events (like customer_agent.events including defaults including identity);
create temp table ds_messages (like public.messages including defaults);
create temp table ds_conversations(id uuid,channel text,customer_id uuid,manual_replied_at timestamptz,archived boolean,
 metadata jsonb,external_customer_id text,window_expires_at timestamptz,last_inbound_at timestamptz);
create temp table ds_customers(id uuid,display_name text);
create temp table ds_customer_identities(id uuid,customer_id uuid,external_id text,normalized_phone text,channel text);
do $setup$
declare fn regprocedure; src text; tab text;
begin
 foreach fn in array array['public.icetak_agent_desk(text,jsonb,text)'::regprocedure,'customer_agent.expire_desk()'::regprocedure,
 'public.icetak_customer_agent(text,jsonb,text)'::regprocedure,'public.icetak_agent_handoff(text,jsonb,text)'::regprocedure] loop
  src:=pg_get_functiondef(fn);
  foreach tab in array array['jobs','control','pauses','handoffs','events','expire_desk'] loop
   src:=replace(src,'customer_agent.'||tab,'pg_temp.ds_'||tab);
  end loop;
  foreach tab in array array['messages','conversations','customers','customer_identities','icetak_agent_desk','icetak_customer_agent','icetak_agent_handoff'] loop
   src:=replace(src,'public.'||tab,'pg_temp.ds_'||tab);
  end loop;
  execute src;
 end loop;
end $setup$;
create trigger ds_expire after insert on ds_messages for each row execute function pg_temp.ds_expire_desk();
do $test$
declare th uuid:=gen_random_uuid(); mid uuid; j uuid; r jsonb; ref jsonb; claim jsonb; phase text;
begin
 insert into ds_control(enabled,whatsapp,shopee) values(true,'draft','draft');
 insert into ds_customers values(th,'Test');
 insert into ds_conversations values(th,'whatsapp',th,null,false,'{}','QA',now()+interval '12 hours',now());
 foreach phase in array array['edit','dismiss','pause','setting','refresh','identity','send','unknown','reply'] loop
   begin -- undo only this fixture before starting the next case
   mid:=gen_random_uuid();j:=gen_random_uuid();
   insert into ds_messages(id,conversation_id,channel,direction,sender_type,message_type,status,source,provider_message_id,text_content,created_at)
    values(mid,th,'whatsapp','inbound','customer','text','received','customer',mid::text,'salam',now());
   insert into ds_jobs(id,conversation_id,message_id,channel,provider_key,revision,state,due,result)
    values(j,th,mid,'whatsapp',mid::text,0,'staff',now(),'{"ackStatus":"draft","action":"staff","text":"Hi"}');
   insert into ds_handoffs(conversation_id,job_id) values(th,j);
   ref:=jsonb_build_object('conversation_id',th,'message_id',mid,'text','Hi');
   r:=pg_temp.ds_icetak_agent_desk('view',ref,'QA');
   if r->>'active' is distinct from 'true' or r->>'text' is distinct from 'Hi' then raise exception 'no card';end if;
   ref:=ref||jsonb_build_object('version',r->>'version');
   if phase='edit' then
    perform pg_temp.ds_icetak_agent_desk('replace',ref||'{"result":{"action":"reply","text":"Salam!"}}','QA');
    if pg_temp.ds_icetak_agent_desk('view',ref,'QA')->>'text' is distinct from 'Salam!' then raise exception 'replace';end if;
   elsif phase='dismiss' then
    perform pg_temp.ds_icetak_agent_desk('dismiss',ref,'QA');
    if exists(select from ds_handoffs where resolved_at is null) then raise exception 'still pending';end if;
   elsif phase='pause' then
    perform pg_temp.ds_icetak_agent_desk('takeover',ref,'QA');
    if not exists(select from ds_pauses) then raise exception 'not paused';end if;
    r:=pg_temp.ds_icetak_agent_desk('view',ref,'QA');
    perform pg_temp.ds_icetak_agent_desk('resume',ref||jsonb_build_object('version',r->>'version'),'QA');
    if exists(select from ds_pauses) then raise exception 'still paused';end if;
   elsif phase='setting' then update ds_control set revision=1;
   elsif phase='refresh' then
    update ds_jobs set result=result||jsonb_build_object('messageRevision',mid::text||'@'||(select coalesce(updated_at,created_at)::text from ds_messages where id=mid),
       'teachable',true);
    update ds_control set revision=1;
    if pg_temp.ds_icetak_agent_desk('reserve',ref,'QA') ? 'lease' then raise exception 'old approval';end if;
    r:=pg_temp.ds_icetak_agent_desk('view',ref,'QA');
    if r->>'active' is distinct from 'true' or r->>'refresh' is distinct from 'true' or r->>'text' is not null or r->>'teachable'='true'
       or jsonb_array_length(pg_temp.ds_icetak_agent_desk('list','{}','QA')->'rows')<>1 then raise exception 'bad refresh card';end if;
    ref:=ref||jsonb_build_object('version',r->>'version');
    if pg_temp.ds_icetak_agent_desk('reserve',ref,'QA') ? 'lease' then raise exception 'refresh approval';end if;
    if pg_temp.ds_icetak_agent_desk('replace',ref||'{"result":{"action":"staff","text":"old"}}','QA')->>'ok'='true'
       then raise exception 'unplanned refresh';end if;
    update ds_control set whatsapp='auto',revision=2;
    if pg_temp.ds_icetak_agent_desk('view',ref,'QA')->>'inactive' is distinct from 'true' then raise exception 'auto refresh';end if;
    update ds_control set whatsapp='draft',revision=3;
    claim:='{"result":{"action":"staff","engine":"SOP","policy":"QA","text":"new"}}';
    if pg_temp.ds_icetak_agent_desk('replace',ref||claim,'QA')->>'ok'='true' then raise exception 'second config';end if;
    ref:=ref||jsonb_build_object('version',pg_temp.ds_icetak_agent_desk('view',ref,'QA')->>'version');
    if pg_temp.ds_icetak_agent_desk('replace',ref||claim,'QA')->>'ok' is distinct from 'true' then raise exception 'no refresh';end if;
    r:=pg_temp.ds_icetak_agent_desk('view',ref,'QA');
    if r->>'text' is distinct from 'new' or r->>'refresh' is distinct from 'false' or r->>'version'=ref->>'version'
       or not exists(select 1 from ds_jobs where state='staff' and receipt is null and revision=3) then raise exception 'no fresh card';end if;
   elsif phase='identity' then update ds_conversations set external_customer_id='other';
   elsif phase='reply' then
    insert into ds_messages(conversation_id,channel,direction,sender_type,message_type,status,source,provider_message_id,created_at)
     values(th,'whatsapp','outbound','system','text','sent','customer',gen_random_uuid()::text,now()+interval '1 second');
    if exists(select from ds_jobs where state<>'skipped') or exists(select from ds_handoffs where resolved_at is null)
      then raise exception 'did not invalidate';end if;
   else
    claim:=pg_temp.ds_icetak_agent_desk('reserve',ref,'QA');
    if claim->>'lease' is null then raise exception 'reservation';end if;
    if pg_temp.ds_icetak_agent_desk('reserve',ref,'QA2') ? 'lease' then raise exception 'double claim';end if;
    if phase='send' then claim:=claim||'{"receipt":"fixture"}';end if;
    r:=pg_temp.ds_icetak_agent_desk('settle',claim,'QA');
    if r->>'state' is distinct from (case when phase='send' then 'sent' else 'uncertain' end) then raise exception 'receipt';end if;
    if pg_temp.ds_icetak_agent_desk('settle',claim,'QA') ? 'state' then raise exception 'second receipt';end if;
   end if;
   if pg_temp.ds_icetak_agent_desk('reserve',ref,'QA2') ? 'lease' then raise exception 'stale claim %',phase;end if;
   raise exception using errcode='ZC003',message='reset fixture';
   exception when sqlstate 'ZC003' then null;
   end;
 end loop;
end $test$;
select 'PASS' as desk;
rollback;
