-- Unified Inbox. Opt-in media analysis. The same singleton lock serializes
-- live text, live media and sandbox reservations. Never persist file contents.
alter table customer_agent.control
 add column vision_enabled boolean not null default false,
 add column vision_limit int not null default 10 check (vision_limit between 0 and 100);

create table customer_agent.vision (
 id uuid primary key default gen_random_uuid(),
 scope text not null,
 digest text not null check(digest ~ '^[0-9a-f]{64}$'),
 message_ids uuid[] not null default '{}',
 created_at timestamptz not null default now(),
 result jsonb check(jsonb_typeof(result)='object' and octet_length(result::text)<=1600),
 unique(scope,digest)
);
alter table customer_agent.vision enable row level security;
revoke all on customer_agent.vision from public,anon,authenticated;
grant select,insert,update,delete on customer_agent.vision to service_role;
create index vision_expiry on customer_agent.vision(created_at);
select cron.schedule('customer-agent-vision-expire','7 * * * *',
 $$delete from customer_agent.vision where created_at<=now()-interval '24 hours'$$);

create function public.icetak_agent_media(p_action text,p_data jsonb default '{}',p_actor text default 'worker')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 cfg customer_agent.control;
 cached customer_agent.vision;
 first_today timestamptz:=date_trunc('day',now() at time zone 'Asia/Kuala_Lumpur') at time zone 'Asia/Kuala_Lumpur';
 sandbox boolean:=p_data->>'tester' is not null;
 owner_scope text;
 data jsonb;
 test_count int;
 live_count int;
 mid uuid;
begin
 if p_action in ('save','begin','budget') then
   select * into cfg from customer_agent.control for update;
 else
   select * into cfg from customer_agent.control;
 end if;
 if p_action='settings' then return to_jsonb(cfg); end if;
 if p_action='save' then
   if cfg.revision is distinct from (p_data->>'revision')::int then return '{"error":"STALE_SETTINGS"}'; end if;
   update customer_agent.control set vision_enabled=coalesce((p_data->>'vision_enabled')::boolean,false),
     vision_limit=coalesce((p_data->>'vision_limit')::int,cfg.vision_limit);
   return public.icetak_customer_agent('save',p_data,p_actor);
 end if;
 select count(*) filter(where scope like 'test:%'),count(*) filter(where scope like 'chat:%')
   into test_count,live_count from customer_agent.vision where created_at>=first_today;
 if p_action='snapshot' then
   data:=public.icetak_customer_agent('snapshot',p_data,p_actor);
   return data||jsonb_build_object('vision_used',live_count,'test_used',test_count,'used',(data->>'used')::int+test_count);
 end if;
 if p_action='budget' or p_action='begin' then
   -- Reserve even when a provider times out. No automatic paid retries.
   if (select count(*) from customer_agent.jobs where gpt_at>=first_today)+test_count>=cfg.daily_limit then
     if p_action='budget' then return '{"allowed":false}'; end if;
     -- Cached media is still available with no new cost.
     data:='{"full":true}';
   end if;
   if p_action='budget' then return public.icetak_customer_agent('budget',p_data,p_actor); end if;
 end if;
 if sandbox then
   owner_scope:='test:'||(p_data->>'tester')::uuid;
 else
   owner_scope:='chat:'||(p_data->>'conversation_id')::uuid;
 end if;
 if p_action='lookup' then
   return coalesce((select jsonb_object_agg(k,v.result)
     from customer_agent.vision v cross join lateral unnest(
       case when sandbox then array[v.id] else v.message_ids end) k
     where v.scope=owner_scope and v.created_at>now()-interval '24 hours'
       and v.result is not null and (p_data->'ids') ? k::text),'{}'::jsonb);
 elsif p_action='complete' then
   update customer_agent.vision set result=p_data->'result'
    where scope=owner_scope and id=(p_data->>'ref')::uuid and result is null
      and created_at>now()-interval '2 minutes' returning * into cached;
   if not found then return '{"error":"EXPIRED"}'; end if;
   return jsonb_build_object('ref',cached.id,'result',cached.result);
 elsif p_action<>'begin' then raise exception 'INVALID_MEDIA_ACTION';
 end if;
 if cfg.daily_limit=0 or cfg.vision_limit=0 then return '{"error":"DISABLED"}'; end if;
 if not sandbox then
   mid:=(p_data->>'message_id')::uuid;
   if not cfg.vision_enabled or not cfg.enabled or not exists(
      select 1 from customer_agent.jobs j join public.messages m on m.conversation_id=j.conversation_id
       where j.id=(p_data->>'id')::uuid and j.lease=(p_data->>'lease')::uuid and j.state='working'
         and j.due>now() and j.conversation_id=(p_data->>'conversation_id')::uuid
         and m.id=mid and m.direction='inbound' and m.sender_type='customer'
         and not coalesce(m.is_history,false) and m.channel=j.channel and m.status='received'
         and m.message_type in ('image','document','file') and m.created_at>=cfg.changed_at
         and m.created_at>now()-interval '15 minutes') then return '{"error":"DISABLED"}'; end if;
   if public.icetak_customer_agent('read',p_data,p_actor) ? 'error' then return '{"error":"STALE_JOB"}'; end if;
 end if;
 delete from customer_agent.vision where scope=owner_scope and created_at<=now()-interval '24 hours';
 select * into cached from customer_agent.vision where scope=owner_scope and digest=p_data->>'digest';
 if found then
   if cached.result is null then return '{"error":"BUSY"}'; end if;
   if not sandbox and not mid=any(cached.message_ids) then
     update customer_agent.vision set message_ids=array_append(message_ids,mid) where id=cached.id;
   end if;
   return jsonb_build_object('ref',cached.id,'result',cached.result,'cached',true);
 end if;
 if data ? 'full' or (sandbox and test_count>=5) or (not sandbox and (live_count>=cfg.vision_limit or
     (select count(*) from customer_agent.vision where scope=owner_scope and created_at>=first_today)>=3)) then
   return '{"error":"LIMIT"}';
 end if;
 if not sandbox and (public.icetak_customer_agent('budget',p_data,p_actor)->>'allowed') is distinct from 'true' then
   return '{"error":"LIMIT"}';
 end if;
 insert into customer_agent.vision(scope,digest,message_ids) values(owner_scope,p_data->>'digest',
    case when sandbox then '{}'::uuid[] else array[mid] end) returning * into cached;
 return jsonb_build_object('ref',cached.id,'reserved',true);
end $$;
revoke all on function public.icetak_agent_media(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.icetak_agent_media(text,jsonb,text) to service_role;
