-- Run on Unified Inbox. Temporary tables contain synthetic messages only.
-- Simulate the clock, cron catalog and interval change on private fixtures.
-- No changes to settings, live jobs, chat data or the actual scheduler.
begin;
set local lock_timeout='2s';
create temp table qa_jobs (like customer_agent.jobs including defaults including indexes);
create temp table qa_messages (like public.messages including defaults);
create temp table qa_pauses (like customer_agent.pauses including defaults including indexes);
create temp table qa_control (like customer_agent.control including defaults);
create temp table qa_conversations(id uuid primary key, manual_replied_at timestamptz,archived boolean,metadata jsonb);
create temp table qa_events (like customer_agent.events including defaults including identity);
create temp table qa_customers(id uuid,display_name text);
create temp table qa_cron as select jobid,jobname,username,database,command,schedule from cron.job
 where jobname='customer-agent-inbox';
create function pg_temp.qa_interval(job_id bigint,schedule text) returns void language sql as $$
 update pg_temp.qa_cron set schedule=$2 where jobid=$1
$$;
create temp table qa_clock(t timestamptz);
insert into qa_clock values(now());
create function pg_temp.qa_now() returns timestamptz language sql stable as 'select t from pg_temp.qa_clock';
alter table qa_jobs alter created_at set default pg_temp.qa_now();
create function pg_temp.qa_read(thread uuid,a text,b text,c integer,d integer) returns jsonb language sql as $$
 select jsonb_build_object('rows',jsonb_build_array(jsonb_build_object('id',thread,'revision',m.id::text||'@'||coalesce(m.updated_at,m.created_at)::text)))
 from pg_temp.qa_messages m where conversation_id=thread order by created_at desc,id desc limit 1
$$;
do $setup$
declare fn regprocedure; code text; tab text;
begin
 foreach fn in array array['customer_agent.enqueue()'::regprocedure,'public.icetak_customer_agent(text,jsonb,text)'::regprocedure] loop
   code:=pg_get_functiondef(fn);
   foreach tab in array array['jobs','pauses','events','control'] loop
     code:=replace(code,'customer_agent.'||tab,'pg_temp.qa_'||tab);
   end loop;
   code:=replace(replace(replace(code,'public.messages','pg_temp.qa_messages'),'public.conversations','pg_temp.qa_conversations'),'public.customers','pg_temp.qa_customers');
   code:=replace(replace(replace(code,'public.icetak_ai_inbox_read','pg_temp.qa_read'),'public.icetak_customer_agent','pg_temp.qa_agent'),'customer_agent.enqueue','pg_temp.qa_enqueue');
   code:=replace(replace(code,'clock_timestamp()','now()'),'now()','pg_temp.qa_now()');
   execute code;
 end loop;
 select pg_get_triggerdef(oid) into strict code from pg_trigger where tgname='agent_customer_inbound' and tgrelid='public.messages'::regclass;
 if position('ON public.messages' in code)=0 or position('customer_agent.enqueue()' in code)=0 then raise exception 'unexpected trigger definition';end if;
 execute replace(replace(code,'ON public.messages','ON pg_temp.qa_messages'),'customer_agent.enqueue()','pg_temp.qa_enqueue()');
 code:=pg_get_functiondef('customer_agent.sync_poll_interval()'::regprocedure);
 execute replace(replace(replace(code,'customer_agent.sync_poll_interval','pg_temp.qa_poll'),'cron.job','pg_temp.qa_cron'),'cron.alter_job','pg_temp.qa_interval');
 create trigger qa_poll_interval after update of enabled,whatsapp,shopee on pg_temp.qa_control
  for each row execute function pg_temp.qa_poll();
end $setup$;
create function pg_temp.qa_put(th uuid,sec int,body text,typ text default 'text',ch text default 'whatsapp',payload jsonb default '{}',provider text default null)
returns uuid language plpgsql as $func$
declare mid uuid:=gen_random_uuid();
begin
 update qa_clock set t=now()+make_interval(secs=>sec);
 insert into qa_messages(id,conversation_id,channel,direction,sender_type,message_type,status,source,provider_message_id,text_content,raw_payload,created_at)
 values(mid,th,ch,'inbound','customer',typ,'received',case when ch='shopee' then 'shopee_webhook' else 'customer' end,
   coalesce(provider,mid::text),body,payload,pg_temp.qa_now());
 return mid;
end $func$;
do $tests$
declare th uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid(); mid uuid; first_mid uuid; old_job uuid; mid_off uuid;
        a jsonb; b jsonb; payload jsonb; m record; ch text; t int; orig bigint;
begin
 insert into qa_control default values;
 insert into qa_conversations values(th,null,false,'{}'),(other_id,null,false,'{}');
 perform pg_temp.qa_put(th,0,'Salam');
 if exists(select from qa_jobs) then raise exception 'disabled'; end if;
 select jobid into strict orig from qa_cron where jobname='customer-agent-inbox';
 update qa_control set enabled=true,shopee='draft',whatsapp='auto';
 if (select schedule from qa_cron where jobid=orig) is distinct from '1 second' then raise exception 'active cadence';end if;

 foreach ch in array array['whatsapp','shopee'] loop
   for m in select * from (values
    ('Salam kak 😊','text',15),('Hi','text',15),('Assalamualaikum','text',15),
    ('Harga acrylic A6 berapa?','text',8),('boleh pos hari ni?','text',8),('ada contoh ke','text',8),
    ('nak order edible','text',15),('6 inch','text',15),('A6','text',15),('bulat','text',15),('2pcs','text',15),
    ('','image',20),('file.pdf','document',20),('','file',20),('Betul','text',8)) v(body,typ,seconds) loop
     truncate qa_jobs,qa_messages;
     mid:=pg_temp.qa_put(th,1,m.body,m.typ,ch);
     if not exists(select from qa_jobs where message_id=mid and due=pg_temp.qa_now()+make_interval(secs=>m.seconds)) then
       raise exception 'wrong timing % / %',ch,m.body;end if;
   end loop;
 end loop;

 truncate qa_jobs,qa_messages;
 first_mid:=pg_temp.qa_put(th,1,'Salam kak');
 perform pg_temp.qa_put(th,3,'Nak order edible');
 perform pg_temp.qa_put(th,5,'6 inch');
 mid:=pg_temp.qa_put(th,8,'Bulat');
 if (select count(*) from qa_jobs where state='skipped' and reason='NEW_MESSAGE')<>3 or
   not exists(select from qa_jobs where message_id=mid and batch_started_at=now()+interval '1 second' and due=now()+interval '23 seconds') then raise exception 'group';end if;
 -- A replay and a delayed webhook cannot cancel or extend the latest job.
 perform pg_temp.qa_put(th,8,'Bulat','text','whatsapp','{}',mid::text);
 perform pg_temp.qa_put(th,2,'Old message');
 if (select count(*) from qa_jobs)<>4 or not exists(select from qa_jobs where message_id=mid and state='queued') then raise exception 'dedup';end if;
 update qa_clock set t=now()+interval '22 seconds';
 if pg_temp.qa_agent('claim')<>'[]'::jsonb then raise exception 'early';end if;
 update qa_clock set t=now()+interval '23 seconds';
 a:=pg_temp.qa_agent('claim');
 if jsonb_array_length(a)<>1 or a#>>'{0,message_id}' is distinct from mid::text or pg_temp.qa_agent('claim')<>'[]'::jsonb then raise exception 'one claim';end if;
 mid:=pg_temp.qa_put(th,24,'gambar','image');
 if pg_temp.qa_agent('reserve',a->0)->>'error' is distinct from 'STALE_JOB' then raise exception 'late send';end if;
 perform pg_temp.qa_put(other_id,25,'harga?','text','shopee');
 perform pg_temp.qa_put(th,26,'yang ini');
 if not exists(select from qa_jobs where conversation_id=th and state='queued' and batch_kind='media' and due=now()+interval '46 seconds') then raise exception 'media caption';end if;
 for t in 27..45 loop mid:=pg_temp.qa_put(th,t,'satu lagi');end loop;
 if not exists(select from qa_jobs where message_id=mid and due=now()+interval '46 seconds') then raise exception '45s limit';end if;
 b:=pg_temp.qa_agent('claim');
 if jsonb_array_length(b)<>1 or b#>>'{0,conversation_id}' is distinct from other_id::text then raise exception 'thread isolation';end if;
 update qa_clock set t=now()+interval '46 seconds';
 b:=pg_temp.qa_agent('claim');
 if jsonb_array_length(b)<>1 or b#>>'{0,message_id}' is distinct from mid::text then raise exception 'deadline';end if;

 truncate qa_jobs,qa_messages;
 perform pg_temp.qa_put(th,1,'nak order');
 insert into qa_messages(conversation_id,channel,direction,sender_type,message_type,status,source,created_at)
 values(th,'whatsapp','outbound','seller','text','sent','customer',now()+interval '2 seconds');
 mid:=pg_temp.qa_put(th,3,'harga?');
 if not exists(select from qa_jobs where message_id=mid and batch_started_at=now()+interval '3 seconds' and due=now()+interval '11 seconds') then raise exception 'outbound boundary';end if;
 perform pg_temp.qa_agent('pause',jsonb_build_object('conversation_id',th,'paused',true));
 perform pg_temp.qa_put(th,4,'Salam');
 if exists(select from qa_jobs where state='queued') then raise exception 'pause';end if;
 perform pg_temp.qa_agent('pause',jsonb_build_object('conversation_id',th,'paused',false));
 payload:='{"data":{"raw":{"message":{"interactive":{"button_reply":{"id":"ico:11111111-2222-4333-8444-555555555555:ok"}},"context":{"id":"receipt"}}}}}';
 mid:=pg_temp.qa_put(th,5,'Betul','interactive','whatsapp',payload);
 a:=pg_temp.qa_agent('claim');
 if jsonb_array_length(a)<>1 or a#>>'{0,message_id}' is distinct from mid::text or a#>>'{0,batch_kind}' is distinct from 'button' then raise exception 'button';end if;
 old_job:=(a#>>'{0,id}')::uuid;
 update qa_jobs set state='sending' where id=old_job;
 perform pg_temp.qa_put(th,6,'Betul','text','whatsapp',payload#-'{data,raw,message,context}');
 perform pg_temp.qa_put(other_id,7,'Betul','text','shopee',payload);
 if exists(select from qa_jobs where state='queued' and due<=pg_temp.qa_now()) or
   not exists(select from qa_jobs where id=old_job and state='sending') then raise exception 'guard or reserved';end if;
 update qa_control set whatsapp='off',shopee='off';
 if (select schedule from qa_cron where jobid=orig) is distinct from '10 seconds' then raise exception 'off cadence';end if;
 mid_off:=pg_temp.qa_put(th,8,'hello');
 if exists(select from qa_jobs where message_id=mid_off) then raise exception 'channel off';end if;
 update qa_control set whatsapp='draft';
 if (select schedule from qa_cron where jobid=orig) is distinct from '1 second' then raise exception 'draft';end if;
 update qa_control set enabled=false;
 if (select schedule from qa_cron where jobid=orig) is distinct from '10 seconds' then raise exception 'master off';end if;
end $tests$;
select 'PASS' as timing, (select count(*) from qa_jobs) as synthetic_jobs;
rollback;
