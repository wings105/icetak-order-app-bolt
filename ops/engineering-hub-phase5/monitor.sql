-- Owner-only monitor. Bounded page and server-side counts. No mutation.
begin;
create function icetak_engineering.monitor(p_status text,p_search text,p_offset integer,p_limit integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=icetak_engineering.require_owner(); t jsonb; locks jsonb; conflicts jsonb; releases jsonb; counts jsonb; nowv timestamptz:=statement_timestamp();
begin
 if p_offset is null or p_offset not between 0 and 10000 or p_limit is null or p_limit not between 1 and 100 or length(coalesce(p_search,''))>200 or (p_status is not null and p_status not in ('working','testing','ready_for_review','releasing','blocked','interrupted','finished','stale')) then raise exception 'invalid monitor filter' using errcode='22023'; end if;
 select jsonb_build_object('active_tasks',count(*) filter(where status in ('working','testing','ready_for_review','releasing')),'active_sessions',count(distinct session_id) filter(where status in ('working','testing','ready_for_review','releasing') and last_heartbeat_at>nowv-interval '15 minutes'),'blocked',count(*) filter(where status='blocked'),'stale',count(*) filter(where status in ('working','testing','ready_for_review','releasing') and last_heartbeat_at<=nowv-interval '15 minutes'),'finished',count(*) filter(where status='finished')) into counts from icetak_engineering.tasks;
 counts:=counts||jsonb_build_object('active_locks',(select count(*) from icetak_engineering.resource_leases where expires_at>nowv),'unresolved_releases',(select count(*) from icetak_engineering.releases where state in ('reserved','applying','needs_recovery')));
 select coalesce(jsonb_agg(to_jsonb(q) order by q.updated_at desc,q.id),'[]') into t from (select id,agent,status,version,evidence_level,detail,blocker,updated_at,last_heartbeat_at,finished_at from icetak_engineering.tasks where
 (p_status is null or status=p_status or (p_status='stale' and status in ('working','testing','ready_for_review','releasing') and last_heartbeat_at<=nowv-interval '15 minutes'))
 and (coalesce(p_search,'')='' or strpos(lower(agent||' '||detail::text),lower(p_search))>0)
 order by updated_at desc,id limit p_limit offset p_offset) q;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.expires_at,q.resource_key),'[]') into locks from (select l.resource_key,l.task_id,l.fence::text as fence,l.expires_at,a.agent from icetak_engineering.resource_leases l join icetak_engineering.tasks a on a.id=l.task_id where l.expires_at>nowv order by l.expires_at,l.resource_key limit 100) q;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc),'[]') into conflicts from (select e.task_id,a.agent,e.created_at,e.result->'conflicts' as conflicts from icetak_engineering.lease_events e join icetak_engineering.tasks a on a.id=e.task_id where e.result->>'ok'='false' order by e.created_at desc limit 50) q;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.updated_at desc),'[]') into releases from (select id,task_id,state,version,plan,detail,updated_at from icetak_engineering.releases order by updated_at desc limit 50) q;
 return jsonb_build_object('counts',counts,'tasks',t,'locks',locks,'conflicts',conflicts,'releases',releases,'server_time',nowv,'limit',p_limit,'offset',p_offset);
end $$;
revoke all on function icetak_engineering.monitor(text,text,integer,integer) from public,anon,authenticated,service_role;
grant execute on function icetak_engineering.monitor(text,text,integer,integer) to authenticated;
create function public.icetak_engineering_monitor(p_status text default null,p_search text default null,p_offset integer default 0,p_limit integer default 40)
returns jsonb language sql stable security invoker set search_path='' as $$ select icetak_engineering.monitor(p_status,p_search,p_offset,p_limit); $$;
revoke all on function public.icetak_engineering_monitor(text,text,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.icetak_engineering_monitor(text,text,integer,integer) to authenticated;
commit;
