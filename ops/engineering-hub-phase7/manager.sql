-- Phase 7 candidate: owner-only bounded roster and handoff context. No dispatch.
begin;
create function icetak_engineering.manager_context()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=icetak_engineering.require_owner(); agents jsonb; tasks jsonb; locks jsonb; counts jsonb; nowv timestamptz:=statement_timestamp();
begin
 select coalesce(jsonb_agg(to_jsonb(q) order by q.label,q.id),'[]') into agents from (
  select a.id,a.label,a.resources,a.expires_at,a.revoked_at,
    (a.revoked_at is null and a.expires_at>nowv) as enabled,
    exists(select 1 from icetak_engineering.agent_tasks b join icetak_engineering.tasks t on t.id=b.task_id where b.agent_id=a.id and t.status in ('working','testing','ready_for_review','releasing')) as busy
  from icetak_engineering.agents a where a.owner_uid=u order by a.label,a.id limit 100) q;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.updated_at desc,q.id),'[]') into tasks from (
  select t.id,t.agent,t.status,t.version,t.detail->>'title' as title,t.detail->>'branch' as branch,t.detail->'resources' as resources,
    t.detail->>'next_action' as next_action,t.blocker,t.updated_at,b.agent_id
  from icetak_engineering.tasks t left join icetak_engineering.agent_tasks b on b.task_id=t.id
  where t.owner_uid=u and t.status in ('blocked','interrupted') order by t.updated_at desc,t.id limit 100) q;
 -- Global lock keys only; no unrelated task details are exposed.
 select coalesce(jsonb_agg(q.resource_key order by q.resource_key),'[]') into locks from (
  select resource_key from icetak_engineering.resource_leases where expires_at>nowv order by resource_key limit 1000) q;
 counts:=jsonb_build_object('agents',(select count(*) from icetak_engineering.agents where owner_uid=u),
 'stopped',(select count(*) from icetak_engineering.tasks where owner_uid=u and status in ('blocked','interrupted')),
 'locks',(select count(*) from icetak_engineering.resource_leases where expires_at>nowv));
 return jsonb_build_object('agents',agents,'stopped_tasks',tasks,'locked_resources',locks,'counts',counts,
 'complete',((counts->>'agents')::bigint<=100 and (counts->>'stopped')::bigint<=100 and (counts->>'locks')::bigint<=1000),
 'server_time',nowv,'dispatch_available',false,'provider_enforcement',false);
end $$;
revoke all on function icetak_engineering.manager_context() from public,anon,authenticated,service_role;
grant execute on function icetak_engineering.manager_context() to authenticated;
create function public.icetak_engineering_manager_context()
returns jsonb language sql stable security invoker set search_path='' as $$ select icetak_engineering.manager_context(); $$;
revoke all on function public.icetak_engineering_manager_context() from public,anon,authenticated,service_role;
grant execute on function public.icetak_engineering_manager_context() to authenticated;
commit;
