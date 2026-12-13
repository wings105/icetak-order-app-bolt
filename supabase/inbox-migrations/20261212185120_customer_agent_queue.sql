-- Unified Inbox. Keep ingress local. No network call runs in a message transaction.
create schema customer_agent;
revoke all on schema customer_agent from public,anon,authenticated;
grant usage on schema customer_agent to service_role;
create table customer_agent.control(
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 shopee text not null default 'off' check(shopee in ('off','draft','auto')),
 whatsapp text not null default 'off' check(whatsapp in ('off','draft','auto')),
 revision int not null default 0,
 daily_limit int not null default 100 check(daily_limit between 0 and 5000),
 changed_at timestamptz not null default now(), actor text not null default 'install'
);
insert into customer_agent.control default values;
create table customer_agent.pauses(
 conversation_id uuid primary key references public.conversations on delete cascade,
 actor text not null, since timestamptz not null default now()
);
create table customer_agent.events(
 id bigint generated always as identity primary key, event text not null, actor text not null,
 details jsonb not null, created_at timestamptz not null default now()
);
create table customer_agent.jobs(
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.conversations on delete cascade,
 message_id uuid not null unique references public.messages on delete cascade,
 channel text not null, provider_key text not null, revision int not null,
 state text not null default 'queued' check(state in
 ('queued','working','draft','staff','skipped','sending','sent','uncertain','creating','created','failed')),
 lease uuid, attempts int not null default 0, due timestamptz not null default now()+interval '6 seconds',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 result jsonb not null default '{}', reason text, receipt text, draft_id uuid,
 gpt_at timestamptz, unique(conversation_id,provider_key)
);
create index customer_agent_due on customer_agent.jobs(due) where state in ('queued','working','sending','creating');
create index customer_agent_chat on customer_agent.jobs(conversation_id,created_at desc);
create index customer_agent_recent on customer_agent.jobs(created_at desc);
create index customer_agent_credits on customer_agent.jobs(gpt_at) where gpt_at is not null;
alter table customer_agent.control enable row level security;
alter table customer_agent.pauses enable row level security;
alter table customer_agent.events enable row level security;
alter table customer_agent.jobs enable row level security;
grant select,insert,update,delete on all tables in schema customer_agent to service_role;
grant usage on all sequences in schema customer_agent to service_role;

create function customer_agent.enqueue() returns trigger
language plpgsql security definer set search_path='' as $$
declare cfg customer_agent.control;
begin
 select * into cfg from customer_agent.control;
 if not cfg.enabled or (to_jsonb(cfg)->>new.channel)='off' or new.created_at<cfg.changed_at
    or exists(select 1 from customer_agent.pauses where conversation_id=new.conversation_id)
    or nullif(trim(new.provider_message_id),'') is null then return new; end if;
 insert into customer_agent.jobs(conversation_id,message_id,channel,provider_key,revision)
 values(new.conversation_id,new.id,new.channel,new.provider_message_id,cfg.revision)
 on conflict do nothing;
 return new;
exception when others then
 -- Avoid rolling back a genuine inbound when this optional queue is unavailable.
 raise warning 'customer_agent enqueue failed %',sqlstate;
 return new;
end $$;
revoke all on function customer_agent.enqueue() from public,anon,authenticated;
create trigger agent_customer_inbound after insert on public.messages
 for each row when (new.direction='inbound' and new.sender_type='customer' and new.status='received'
 and coalesce(new.is_history,false)=false and
 ((new.channel='shopee' and new.source='shopee_webhook') or
 (new.channel='whatsapp' and new.source in ('customer','webhook'))))
 execute function customer_agent.enqueue();

-- Prevent automatic Shopee sends from becoming training examples for human style.
create function customer_agent.tag_seller() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from customer_agent.jobs j where j.id::text=new.raw_payload->>'send_request_id'
    and j.conversation_id=new.conversation_id and j.state='sending') then
   new.source:='icetak_api';
 end if;
 return new;
end $$;
revoke all on function customer_agent.tag_seller() from public,anon,authenticated;
create trigger agent_shopee_source before insert on public.messages for each row when
 (new.channel='shopee' and new.direction='outbound' and new.raw_payload->>'actor_label'='iCetak Customer Agent')
 execute function customer_agent.tag_seller();

create function public.icetak_customer_agent(p_action text,p_data jsonb default '{}',p_actor text default 'worker')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg customer_agent.control; job customer_agent.jobs; thread uuid;
 data jsonb; mode text; last_id uuid; first_today timestamptz; n int; paused boolean;
begin
 first_today:=date_trunc('day',now() at time zone 'Asia/Kuala_Lumpur') at time zone 'Asia/Kuala_Lumpur';
 if p_action in ('save','pause','budget','reserve','claim') then
   select * into cfg from customer_agent.control for update;
 else
   select * into cfg from customer_agent.control;
 end if;
 if p_action='save' then
   if cfg.revision is distinct from (p_data->>'revision')::int then return '{"error":"STALE_SETTINGS"}'; end if;
   update customer_agent.control set enabled=(p_data->>'enabled')::boolean,
    shopee=p_data->>'shopee',whatsapp=p_data->>'whatsapp',daily_limit=(p_data->>'daily_limit')::int,
    revision=revision+1,changed_at=clock_timestamp(),actor=p_actor returning * into cfg;
   update customer_agent.jobs set state='skipped',reason='SETTINGS_CHANGED',updated_at=now()
   where state in ('queued','working','draft') and revision<>cfg.revision;
   insert into customer_agent.events(event,actor,details) values('settings',p_actor,to_jsonb(cfg));
   return to_jsonb(cfg);
 elsif p_action='pause' then
   thread:=(p_data->>'conversation_id')::uuid;
   if p_data->'paused'='true'::jsonb then
     insert into customer_agent.pauses values(thread,p_actor,now()) on conflict do nothing;
     update customer_agent.jobs set state='staff',reason='TAKEOVER',updated_at=now()
      where conversation_id=thread and state in ('working','queued','draft');
   elsif p_data->'paused'='false'::jsonb then
     delete from customer_agent.pauses where conversation_id=thread;
   else raise exception 'INVALID_PAUSE'; end if;
   insert into customer_agent.events(event,actor,details) values('pause',p_actor,p_data);
   return '{"ok":true}';
 elsif p_action='snapshot' then
   select coalesce(jsonb_agg(to_jsonb(x)),'[]') into data from (
    select j.id,j.conversation_id,j.state,j.channel,j.result,j.reason,j.created_at,j.updated_at,
     j.receipt,j.draft_id,cu.display_name,left(coalesce(m.text_content,m.caption,m.message_type),380) question,
     pa.conversation_id is not null paused
    from customer_agent.jobs j join public.messages m on m.id=j.message_id
    join public.conversations c on c.id=j.conversation_id join public.customers cu on cu.id=c.customer_id
    left join customer_agent.pauses pa on pa.conversation_id=c.id
    where coalesce(p_data->>'state','')='' or j.state=p_data->>'state'
    order by j.created_at desc,j.id desc limit 31 offset least(100000,greatest(0,(p_data->>'offset')::int))
   ) x;
   return jsonb_build_object('settings',to_jsonb(cfg),'jobs',data,
    'used',(select count(*) from customer_agent.jobs where gpt_at>=first_today),
    'paused',(select coalesce(jsonb_agg(to_jsonb(p)),'[]') from customer_agent.pauses p),
    'counts',(select coalesce(jsonb_object_agg(state,njobs),'{}') from
     (select state,count(*) njobs from customer_agent.jobs where created_at>=first_today group by state) s));
 elsif p_action='claim' then
   update customer_agent.jobs set state='uncertain',reason='CHECK_RECEIPT',updated_at=now()
     where state in ('sending','creating') and due<now();
   update customer_agent.jobs set state='staff',reason='WORKER_TIMEOUT',updated_at=now()
     where state='working' and attempts>=2 and due<now();
   if not cfg.enabled then return '[]'; end if;
   with wanted as (
     select j.id from customer_agent.jobs j where j.state in ('queued','working') and j.due<=now()
     order by j.due limit 6 for update skip locked
   ), claimed as (
     update customer_agent.jobs j set state='working',attempts=attempts+1,lease=gen_random_uuid(),
       due=now()+interval '2 minutes',updated_at=now() from wanted where j.id=wanted.id returning j.*
   ) select coalesce(jsonb_agg(to_jsonb(c)),'[]') into data from claimed c;
   return data;
 end if;
 select * into job from customer_agent.jobs where id=(p_data->>'id')::uuid for update;
 if not found or job.lease is null or job.lease is distinct from (p_data->>'lease')::uuid then
  return '{"error":"STALE_JOB"}'; end if;
 if p_action='finish' then
   if not ((job.state='working' and p_data->>'state' in ('staff','draft','skipped','failed'))
      or (job.state='sending' and p_data->>'state' in ('sent','uncertain','failed'))
      or (job.state='creating' and p_data->>'state' in ('created','uncertain','failed'))) then
      return '{"error":"STALE_JOB"}'; end if;
   if p_data->>'state'='created' and nullif(p_data->>'draft_id','') is null then raise exception 'NO_DRAFT'; end if;
   if p_data->>'state'='sent' and nullif(p_data->>'receipt','') is null then raise exception 'NO_RECEIPT'; end if;
   update customer_agent.jobs set state=p_data->>'state',updated_at=now(),
     result=coalesce(p_data->'result',result),reason=p_data->>'reason',
     receipt=p_data->>'receipt',draft_id=(p_data->>'draft_id')::uuid where id=job.id;
   return '{"ok":true}';
 end if;
 if job.state<>'working' then return '{"error":"STALE_JOB"}'; end if;
 thread:=job.conversation_id;
 select id into last_id from public.messages where conversation_id=thread order by created_at desc,id desc limit 1;
 mode:=to_jsonb(cfg)->>job.channel;
 select exists(select 1 from customer_agent.pauses where conversation_id=thread) into paused;
 if not cfg.enabled or mode='off' or job.revision<>cfg.revision or last_id is distinct from job.message_id
    or paused or job.created_at<now()-interval '15 minutes' or exists(
      select 1 from public.conversations where id=thread and (archived or manual_replied_at>=job.created_at))
    or exists(select 1 from customer_agent.jobs j where j.conversation_id=thread and j.id<>job.id
      and j.state in ('sending','creating','uncertain') and j.created_at>now()-interval '24 hours') then
   update customer_agent.jobs set state=case when last_id is distinct from job.message_id then 'skipped' else 'staff' end,
       reason=case when paused then 'TAKEOVER' when last_id is distinct from job.message_id then 'NEW_MESSAGE' else 'CHECK_CHAT' end,updated_at=now() where id=job.id;
   return '{"error":"CHECK_CHAT"}';
 end if;
 if p_action='read' then
    data:=public.icetak_ai_inbox_read(thread,null,'',0,1)#>'{rows,0}';
    return jsonb_build_object('mode',mode,'conversation',data,'shop',(select metadata->>'shop_id' from public.conversations where id=thread));
 elsif p_action='budget' then
    select count(*) into n from customer_agent.jobs where gpt_at>=first_today;
    if n>=cfg.daily_limit or job.gpt_at is not null then return '{"allowed":false}'; end if;
    update customer_agent.jobs set gpt_at=now() where id=job.id;
    return '{"allowed":true}';
 elsif p_action='reserve' then
    if (p_data->>'revision') is distinct from (select m.id::text||'@'||coalesce(m.updated_at,m.created_at)::text from public.messages m where m.id=job.message_id) then
       update customer_agent.jobs set state='staff',reason='CHAT_CHANGED',updated_at=now() where id=job.id;
       return '{"error":"CHAT_CHANGED"}';
    end if;
    if mode<>'auto' or p_data->>'state' not in ('sending','creating') then return '{"error":"MODE_CHANGED"}'; end if;
    if p_data->>'state'='sending' and exists(
      select 1 from customer_agent.jobs j where j.conversation_id=thread and j.state='sent'
      and j.updated_at>now()-interval '10 minutes' and j.result->>'text'=p_data#>>'{result,text}') then
      update customer_agent.jobs set state='staff',reason='REPEATED_REPLY',updated_at=now() where id=job.id;
      return '{"error":"REPEATED_REPLY"}';
    end if;
    update customer_agent.jobs set state=p_data->>'state',result=p_data->'result',updated_at=now(),
      due=now()+interval '3 minutes' where id=job.id;
    return '{"reserved":true}';
 end if;
 raise exception 'INVALID_ACTION';
end $$;
revoke all on function public.icetak_customer_agent(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.icetak_customer_agent(text,jsonb,text) to service_role;

create function customer_agent.tick() returns void language plpgsql security invoker set search_path='' as $$
declare token text;
begin
 if not exists(select 1 from customer_agent.jobs where state in ('queued','working','sending','creating') and due<=now()) then return; end if;
 select setting_value into token from public.private_runtime_settings where setting_key='admin_window_bridge_token';
 if nullif(token,'') is null then return; end if;
 perform net.http_post(url:='https://uujcqcsfghqkukaydruc.supabase.co/functions/v1/customer-agent-inbox',
  headers:=jsonb_build_object('Content-Type','application/json','x-admin-window-token',token),
  body:='{"action":"process"}'::jsonb,timeout_milliseconds:=115000);
end $$;
revoke all on function customer_agent.tick() from public,anon,authenticated;
select cron.schedule('customer-agent-inbox','10 seconds','select customer_agent.tick()');
