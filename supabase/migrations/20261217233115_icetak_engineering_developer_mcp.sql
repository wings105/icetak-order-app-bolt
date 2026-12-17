-- Extend the private Hub. No enrollment, provider grants, schedules or operational writes.
begin;
create index engineering_receipts_task_action on icetak_engineering.agent_receipts(task_id,action,created_at desc);
create table icetak_engineering.lessons (
 id uuid primary key, owner_uid uuid not null, agent_id uuid not null references icetak_engineering.agents,
 task_id uuid not null references icetak_engineering.tasks, resource text not null,
 problem text not null, cause text not null, prevention text not null, evidence text not null,
 created_at timestamptz not null default clock_timestamp()
);
create index engineering_lessons_resource on icetak_engineering.lessons(owner_uid,resource,created_at desc);
alter table icetak_engineering.lessons enable row level security;
revoke all on icetak_engineering.lessons from public,anon,authenticated,service_role;
create trigger immutable_lessons before update or delete on icetak_engineering.lessons
 for each row execute function icetak_engineering.immutable_event();
create trigger preserve_lessons before truncate on icetak_engineering.lessons
 for each statement execute function icetak_engineering.immutable_event();

-- Only metadata on overlapping work is shared. Never disclose a peer's session,
-- notes, evidence, credentials, fences, or resources outside the reader's grants.
create function icetak_engineering.dev_context(a icetak_engineering.agents, p_resource text)
returns jsonb language plpgsql stable set search_path='' as $$
declare pending jsonb; changes jsonb; lessons jsonb; locks jsonb; roadmap jsonb; jobs jsonb;
begin
 if p_resource is not null and not (p_resource=any(a.resources)) then raise exception 'resource denied' using errcode='42501'; end if;
 select coalesce(jsonb_agg(q),'[]') into pending from (
   select t.id,t.status,t.version,t.detail->>'title' title,t.detail->>'next_action' next_action,t.updated_at
   from icetak_engineering.tasks t join icetak_engineering.agent_tasks b on b.task_id=t.id
   where b.agent_id=a.id and t.owner_uid=a.owner_uid and t.status<>'finished'
   order by t.updated_at desc,t.id limit 40) q;
 select coalesce(jsonb_agg(q),'[]') into changes from (
   select t.id,t.status,t.version,t.updated_at,t.detail->>'commit_sha' commit_sha,
    array(select k from jsonb_array_elements_text(t.detail->'resources') s(k) where k=any(a.resources)) resources
   from icetak_engineering.tasks t
   where t.owner_uid=a.owner_uid and (t.detail->'resources') ?| a.resources
    and (p_resource is null or (t.detail->'resources') ? p_resource)
   order by t.updated_at desc,t.id limit 40) q;
 select coalesce(jsonb_agg(q),'[]') into lessons from (
   select l.id,l.resource,l.problem,l.cause,l.prevention,l.evidence,l.created_at from icetak_engineering.lessons l
    where l.owner_uid=a.owner_uid and l.resource=any(a.resources)
     and (p_resource is null or l.resource=p_resource) order by l.created_at desc,l.id limit 20) q;
 select coalesce(jsonb_agg(q),'[]') into locks from (
   select resource_key,expires_at from icetak_engineering.resource_leases
    where resource_key=any(a.resources) and expires_at>statement_timestamp() order by resource_key) q;
 select coalesce(jsonb_agg(q),'[]') into roadmap from (
   select i.id,i.title,i.status,i.progress,i.priority,i.updated_at from public.icetak_roadmap_items i
    where i.status<>'completed' and (('module:roadmap'=any(a.resources) and i.is_public)
       or ('module:roadmap/'||i.id::text)=any(a.resources))
    order by i.priority,i.priority_rank,i.id limit 30) q;
 select coalesce(jsonb_agg(q),'[]') into jobs from (
   select j.jobname,j.active,r.status,r.start_time,r.end_time,
    (select count(*) from cron.job_run_details f where f.jobid=j.jobid
       and f.start_time>statement_timestamp()-interval '24 hours' and f.status='failed') failures_24h
   from cron.job j left join lateral
     (select d.status,d.start_time,d.end_time from cron.job_run_details d
       where d.jobid=j.jobid order by d.runid desc limit 1) r on true
    where ('job:'||j.jobname)=any(a.resources) order by j.jobname limit 50) q;
 return jsonb_build_object('pending',pending,'changes',changes,'lessons',lessons,'roadmap',roadmap,
   'leases',locks,'scheduler',jobs,'database','reachable','observed_at',statement_timestamp(),
   'unresolved_release',exists(select from icetak_engineering.releases where state in ('reserved','applying','needs_recovery')),
   'provider_enforcement',false,'limits',jsonb_build_object('changes',40,'pending',40,'roadmap',30,'lessons',20,'scheduler',50));
end $$;
revoke all on function icetak_engineering.dev_context(icetak_engineering.agents,text) from public,anon,authenticated,service_role;

-- Narrow catalog queries only. The caller cannot choose SQL, schema or function source.
create function icetak_engineering.dev_inspect(a icetak_engineering.agents, k text)
returns jsonb language plpgsql stable set search_path='' as $$
declare n text:=split_part(k,':',3); result jsonb;
begin
 if k is null or not (k=any(a.resources)) then raise exception 'missing grant' using errcode='42501'; end if;
 if k='api:clickup-sync' then
   select coalesce(jsonb_agg(q),'[]') into result from (
     select status,count(*) total,max(updated_at) latest from public.clickup_task_sync_queue
     where updated_at>statement_timestamp()-interval '24 hours' group by status order by status limit 20) q;
 elsif k ~ '^db:table:[a-z_][a-z0-9_]{0,62}$' then
   select coalesce(jsonb_agg(q),'[]') into result from (
    select column_name,data_type,is_nullable from information_schema.columns
    where table_schema='public' and table_name=n order by ordinal_position limit 120) q;
 elsif k ~ '^db:rpc:[a-z_][a-z0-9_]{0,62}$' then
   select coalesce(jsonb_agg(q),'[]') into result from (
    select p.proname,pg_get_function_identity_arguments(p.oid) arguments,p.prosecdef definer,
     has_function_privilege('anon',p.oid,'execute') anon_execute,
     has_function_privilege('authenticated',p.oid,'execute') authenticated_execute
    from pg_proc p join pg_namespace s on s.oid=p.pronamespace
    where s.nspname='public' and p.proname=n and p.prokind='f' limit 12) q;
 elsif k ~ '^db:migration:[0-9]{14}$' then
   select jsonb_build_object('version',n,'applied',exists(select from supabase_migrations.schema_migrations where version=n)) into result;
 else raise exception 'unsupported catalog key' using errcode='22023'; end if;
 return jsonb_build_object('resource',k,'result',result,'observed_at',statement_timestamp());
end $$;
revoke all on function icetak_engineering.dev_inspect(icetak_engineering.agents,text) from public,anon,authenticated,service_role;

-- p_observed comes exclusively from the server, never from tool arguments.
-- Reuse Phase 6 authentication, Phase 2 transitions, Phase 3 leases and append-only receipts.
create function icetak_engineering.developer_call(p_hash text,p_action text,p_args jsonb,p_observed jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 ctx jsonb; a icetak_engineering.agents%rowtype; t icetak_engineering.tasks%rowtype;
 prev icetak_engineering.agent_receipts%rowtype; oldsub text; result jsonb; payload jsonb; claims jsonb;
 tid uuid; sid uuid; rid uuid; ver bigint; tokens jsonb; k text; action text; held boolean;
 report jsonb; proof jsonb; requested jsonb; target uuid; tr jsonb; check_version bigint;
begin
 if p_action is null or p_args is null or jsonb_typeof(p_args)<>'object' or octet_length(p_args::text)>32768
  or p_observed is null or jsonb_typeof(p_observed)<>'object' or octet_length(p_observed::text)>16384
  or p_args::text ~* '(eng_[0-9a-f]{64}|bearer[[:space:]]+[a-z0-9_.-]{8,}|gh[pousr]_[a-z0-9]{15,}|-----BEGIN [A-Z ]*PRIVATE KEY|[?&](token|signature|key)=|eyJ[a-z0-9_-]{10,}\.[a-z0-9_-]+\.)'
 then raise exception 'invalid request' using errcode='22023'; end if;
 ctx:=icetak_engineering.agent_call(p_hash,'context','{}');
 select * into strict a from icetak_engineering.agents where id=(ctx->>'agent_id')::uuid;
 if not ('module:developer-mcp'=any(a.resources)) then raise exception 'developer access required' using errcode='42501'; end if;
 if p_action='context' then return icetak_engineering.dev_context(a,p_args->>'resource'); end if;
 if p_action='inspect' then return icetak_engineering.dev_inspect(a,p_args->>'resource'); end if;
 if p_action not in ('checkin','heartbeat','checkpoint','checkout','handoff','verify','release','record_lesson','roadmap_note','prepare_change') then
   raise exception 'unknown operation' using errcode='22023'; end if;
 tid:=(p_args->>'task_id')::uuid; sid:=(p_args->>'session_id')::uuid; rid:=(p_args->>'request_id')::uuid;
 ver:=(p_args->>'version')::bigint; tokens:=p_args->'tokens'; payload:=coalesce(p_args->'payload','{}');
 if tid is null or sid is null or rid is null or ver is null or ver<0 then raise exception 'missing identity' using errcode='22023'; end if;
 perform icetak_engineering.validate_payload(payload);
 if payload ?| array['agent','release_ref','evidence_level'] or
  (p_action<>'checkin' and payload ?| array['sop_version','sop_checked_at','module_version','rule_ids','current_base_sha','resources','branch','module'])
  then raise exception 'protected attributes' using errcode='42501'; end if;
 oldsub:=current_setting('request.jwt.claim.sub',true);
 perform set_config('request.jwt.claim.sub',a.owner_uid::text,true);
 perform icetak_engineering.require_owner();
 perform pg_advisory_xact_lock(hashtextextended(a.id::text||rid::text,1));
 perform pg_advisory_xact_lock(hashtextextended(tid::text,0));
 select * into t from icetak_engineering.tasks where id=tid for update;
 if found then
   if t.owner_uid<>a.owner_uid or not exists(select from icetak_engineering.agent_tasks b where b.task_id=tid and b.agent_id=a.id) then
    raise exception 'task not assigned' using errcode='42501'; end if;
   perform icetak_engineering.agent_scope(t.detail->'resources',a.resources);
 elsif p_action<>'checkin' or ver<>0 then raise exception 'task not assigned' using errcode='42501'; end if;
 select * into prev from icetak_engineering.agent_receipts where agent_id=a.id and request_id=rid;
 if found then
   if prev.task_id<>tid or prev.action<>'dev_'||p_action or prev.request<>p_args then
    raise exception 'request mismatch' using errcode='22023'; end if;
   -- A retry is a receipt, never a renewed lease or a repeatable provider command.
   result:=(prev.result-'tokens'-'leases')||jsonb_build_object('replayed',true,'authorized',false,'refresh_required',true);
 elsif p_action='checkin' then
   action:=case when ver=0 then 'start' else 'resume' end;
   if action='resume' and payload?'resources' then raise exception 'resume preserves scope' using errcode='22023'; end if;
   if not (payload ?& array['sop_checked_at','sop_version','module_version','rule_ids']) or
    (payload->>'sop_checked_at')::timestamptz not between clock_timestamp()-interval '30 minutes' and clock_timestamp()+interval '30 seconds'
    or (p_observed->>'sop' is distinct from 'drive' and not ('module:sop-attest'=any(a.resources)))
    or (p_observed->>'sop'='drive' and (p_observed->>'master' is distinct from payload->>'sop_version'
      or p_observed->>'system' is distinct from payload->>'module_version'))
    or coalesce(payload->>'current_base_sha',payload->>'base_sha','') is distinct from p_observed->>'base_sha'
    or (action='start' and payload?'current_base_sha') then raise exception 'stale baseline or SOP' using errcode='55000'; end if;
   requested:=coalesce(payload->'resources',t.detail->'resources');
   perform icetak_engineering.agent_scope(requested,a.resources);
   if jsonb_array_length(requested)>50 or requested ?| array['module:developer-mcp','module:sop-attest','module:sop'] then
    raise exception 'invalid work scope' using errcode='22023'; end if;
   select jsonb_object_agg(v,null::text) into claims from jsonb_array_elements_text(requested) s(v);
   begin
     tr:=icetak_engineering.mutate(action,tid,rid,sid,ver,payload||jsonb_build_object('agent',a.label));
     if action='start' then insert into icetak_engineering.agent_tasks(task_id,agent_id) values(tid,a.id); end if;
     result:=icetak_engineering.lease_change('claim',tid,sid,rid,claims,coalesce((p_args->>'ttl')::int,300));
     if result->>'ok'<>'true' then raise exception 'conflict' using errcode='P1001'; end if;
     result:=result||jsonb_build_object('task',tr,'sop_source',p_observed->>'sop','revisions',p_observed->'revisions');
   exception when sqlstate 'P1001' then
     -- All writes inside this block, including start/resume, have rolled back.
     select jsonb_build_object('ok',false,'conflicts',jsonb_agg(x-'task_id'),'retry_with_new_id',true)
       into result from jsonb_array_elements(result->'conflicts') s(x);
   end;
 else
   if t.version<>ver or t.session_id<>sid then raise exception 'stale version' using errcode='40001'; end if;
   if t.status not in ('working','testing','ready_for_review') then raise exception 'inactive task' using errcode='55000'; end if;
   held:=coalesce((select count(*)=jsonb_array_length(t.detail->'resources') from jsonb_object_keys(tokens)),false)
     and not exists(select from jsonb_array_elements_text(t.detail->'resources') r(key) where not (tokens?r.key))
     and icetak_engineering.lease_guard(tid,sid,tokens);
   if held is not true and not (p_action='handoff' or (p_action='checkout' and p_args->>'outcome'='blocked')) then
     raise exception 'lease invalid' using errcode='55000'; end if;
   case p_action
   when 'heartbeat' then
     result:=icetak_engineering.lease_change('renew',tid,sid,rid,tokens,coalesce((p_args->>'ttl')::int,300));
     if result->>'ok'<>'true' then raise exception 'expired' using errcode='55000'; end if;
     tr:=icetak_engineering.mutate('heartbeat',tid,rid,sid,ver,'{}');
     result:=result||jsonb_build_object('task',tr);
   when 'checkpoint' then
     tr:=icetak_engineering.mutate('checkpoint',tid,rid,sid,ver,payload);
     result:=jsonb_build_object('task',tr);
   when 'handoff' then
     target:=(p_args->>'target_agent_id')::uuid;
     if target is null or target=a.id or not exists(select from icetak_engineering.agents g where g.id=target and g.owner_uid=a.owner_uid
        and g.revoked_at is null and g.expires_at>clock_timestamp() and 'module:developer-mcp'=any(g.resources)
        and not exists(select from jsonb_array_elements_text(t.detail->'resources') q(v) where not(v=any(g.resources)))) then
        raise exception 'target unavailable' using errcode='42501'; end if;
     tr:=icetak_engineering.mutate('block',tid,rid,sid,ver,payload||jsonb_build_object('blocker','Owner assignment required for '||target::text));
     result:=jsonb_build_object('task',tr,'assignment','owner_required','assigned',false);
   when 'verify' then
     report:=p_args->'checks';
     if t.status not in ('working','testing') or jsonb_typeof(report) is distinct from 'array' or jsonb_array_length(report) not between 1 and 20
       or exists(select from jsonb_array_elements_text(payload->'files') x(path) where not (t.detail->'resources' ? ('file:'||lower(x.path))))
       or not(payload ?& array['commit_sha','evidence','files','rollback']) or jsonb_array_length(payload->'evidence')<1
       or jsonb_array_length(payload->'files')<1 or exists(select from jsonb_array_elements(report) q(x)
        where jsonb_typeof(x)<>'object' or coalesce(length(btrim(x->>'name')),0) not between 1 and 100
         or (x?'measured_ms')<>(x?'budget_ms') or (x->>'measured_ms')::bigint>(x->>'budget_ms')::bigint
         or x->'passed' is distinct from 'true'::jsonb or coalesce(length(btrim(x->>'evidence')),0) not between 1 and 500)
       then raise exception 'passing tests required' using errcode='22023'; end if;
     tr:=icetak_engineering.mutate('testing',tid,rid,sid,ver,payload);
     result:=jsonb_build_object('task',tr,'evidence_source','agent_report','production_verified',false,'tests',jsonb_array_length(report));
   when 'release','checkout' then
     if p_action='checkout' and p_args->>'outcome'='blocked' then
       tr:=icetak_engineering.mutate('block',tid,rid,sid,ver,payload);
       result:=jsonb_build_object('task',tr);
     else
       select r.request->'payload',(r.result->'task'->>'version')::bigint into proof,check_version from icetak_engineering.agent_receipts r
       where r.agent_id=a.id and r.task_id=tid and r.action='dev_verify' and r.request->>'session_id'=sid::text
         and (r.result->'task'->>'version')::bigint<=ver order by r.created_at desc limit 1;
       if t.status not in ('testing','ready_for_review') or proof is null or proof->>'commit_sha' is distinct from t.detail->>'commit_sha'
        or exists(select from icetak_engineering.events e where e.task_id=tid and e.version>check_version
          and e.action not in ('heartbeat','ready_for_review')) then raise exception 'verification required' using errcode='55000'; end if;
       if p_action='release' then
         if t.status<>'testing' or p_observed->'passed' is distinct from 'true'::jsonb or
            p_observed->>'head' is distinct from proof->>'commit_sha' or p_observed->>'branch' is distinct from t.detail->>'branch'
            or p_observed->>'base_sha' is distinct from coalesce(t.detail->>'current_base_sha',t.detail->>'base_sha')
            or p_observed->>'master' is distinct from t.detail->>'sop_version' or p_observed->>'system' is distinct from t.detail->>'module_version'
            or p_observed->>'sop' is distinct from 'drive' or jsonb_typeof(p_observed->'revisions') is distinct from 'array'
            or not exists(select from icetak_engineering.agent_receipts h where h.task_id=tid and h.agent_id=a.id
              and h.action='dev_checkin' and h.request->>'session_id'=sid::text and h.result->'revisions'=p_observed->'revisions')
            or p_observed->'files' is distinct from proof->'files'
            or exists(select from jsonb_array_elements_text(proof->'files') x(path) where not (t.detail->'resources' ? ('file:'||lower(x.path)))) then
           raise exception 'release checks failed' using errcode='55000'; end if;
         perform pg_advisory_xact_lock(1836934951,4);
         if exists(select from icetak_engineering.releases where state in ('reserved','applying','needs_recovery')) then
           raise exception 'release unresolved' using errcode='55000'; end if;
         tr:=icetak_engineering.mutate('ready_for_review',tid,rid,sid,ver,jsonb_build_object(
           'summary','Independent CI and diff checks passed. Owner release decision pending.',
           'next_action','Revalidate source, runtime and rollback before owner release.',
           'pr_url','https://github.com/wings105/icetak-order-app-bolt/pull/'||(p_args->>'pr')));
         result:=jsonb_build_object('task',tr,'review',p_observed,'authorized',false,'deployed',false,'state','owner_review_required');
       else
         if p_args->>'outcome' is distinct from 'finished' or payload-array['summary','next_action']<>'{}'::jsonb then
          raise exception 'invalid finish' using errcode='22023'; end if;
         tr:=icetak_engineering.mutate('finish',tid,rid,sid,ver,payload||jsonb_build_object('evidence_level','verified','evidence',proof->'evidence'));
         result:=jsonb_build_object('task',tr,'deployment_claimed',false);
       end if;
     end if;
   when 'record_lesson' then
     k:=p_args->>'resource';
     if k is null or not (t.detail->'resources' ? k) or exists(select from unnest(array['problem','cause','prevention','evidence']) x(v)
       where coalesce(length(btrim(p_args->>v)),0) not between 3 and 500) then raise exception 'invalid lesson' using errcode='22023'; end if;
     insert into icetak_engineering.lessons(id,owner_uid,agent_id,task_id,resource,problem,cause,prevention,evidence)
       values(rid,a.owner_uid,a.id,tid,k,p_args->>'problem',p_args->>'cause',p_args->>'prevention',p_args->>'evidence');
     result:=jsonb_build_object('lesson_id',rid,'resource',k,'policy_changed',false);
   when 'roadmap_note' then
     target:=(p_args->>'item_id')::uuid;
     if target is null or not (t.detail->'resources' ? ('module:roadmap/'||target::text)) or
       coalesce(length(btrim(p_args->>'note')),0) not between 3 and 800 then raise exception 'roadmap scope required' using errcode='42501'; end if;
     insert into public.icetak_roadmap_updates(item_id,body,kind,is_public,created_by)
       values(target,'[Developer MCP '||tid::text||'] '||(p_args->>'note'),'note',false,a.owner_uid);
     result:=jsonb_build_object('recorded',true,'public',false,'status_changed',false);
   when 'prepare_change' then
     k:=p_args->>'resource'; action:=p_args->>'operation';
     if k is null or not (t.detail->'resources'?k) or (action in ('branch','commit','pull_request') and t.detail->>'branch' is distinct from 'dev/'||tid::text) or coalesce(p_args->>'digest','') !~ '^[a-f0-9]{64}$' or
        (case action when 'branch' then k<>'api:github' when 'commit' then k not like 'file:%'
         when 'pull_request' then k<>'api:github' when 'migration' then k not like 'db:migration:%'
         when 'edge_deploy' then k not like 'edge:%' when 'worker_deploy' then k not like 'worker:%'
         when 'rollback' then k !~ '^(edge|worker|db|file):' else true end)
       then raise exception 'operation denied' using errcode='42501'; end if;
     result:=jsonb_build_object('request_id',rid,'operation',action,'resource',k,'digest',p_args->>'digest',
       'branch',t.detail->>'branch','base_sha',coalesce(t.detail->>'current_base_sha',t.detail->>'base_sha'),
       'authorized',false,'executed',false,'state','provider_review_required');
   end case;
 end if;
 if not (result?'replayed' and result->>'replayed'='true') and result->>'ok' is distinct from 'false' then
    insert into icetak_engineering.agent_receipts(agent_id,request_id,task_id,action,request,result)
     values(a.id,rid,tid,'dev_'||p_action,p_args,result);
 end if;
 perform set_config('request.jwt.claim.sub',coalesce(oldsub,''),true);
 return result;
end $$;
revoke all on function icetak_engineering.developer_call(text,text,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function icetak_engineering.developer_call(text,text,jsonb,jsonb) to service_role;
create function public.icetak_engineering_dev(p_hash text,p_action text,p_args jsonb,p_observed jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
 select icetak_engineering.developer_call(p_hash,p_action,p_args,p_observed);
$$;
revoke all on function public.icetak_engineering_dev(text,text,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.icetak_engineering_dev(text,text,jsonb,jsonb) to service_role;

-- Dedicated OAuth authorization codes and rotating token pairs. Only hashes are retained.
-- This is a transport for previously enrolled agents, never an enrollment path.
create table icetak_engineering.developer_sessions (
 id uuid primary key default gen_random_uuid(),
 agent_id uuid not null references icetak_engineering.agents,
 grant_hash text not null,
 client_id text not null, redirect_uri text not null, challenge text not null,
 code_hash text unique, access_hash text unique, refresh_hash text unique,
 code_until timestamptz not null, access_until timestamptz, refresh_until timestamptz,
 created_at timestamptz not null default clock_timestamp()
);
create index developer_sessions_agent on icetak_engineering.developer_sessions(agent_id,created_at desc);
alter table icetak_engineering.developer_sessions enable row level security;
revoke all on icetak_engineering.developer_sessions from public,anon,authenticated,service_role;

create function icetak_engineering.developer_session(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 h text:=p_data->>'hash'; a icetak_engineering.agents%rowtype; s icetak_engineering.developer_sessions%rowtype;
 client text:=p_data->>'client'; tm timestamptz:=clock_timestamp();
begin
 if p_action is null or p_action not in ('issue','code','refresh','resolve','revoke')
    or coalesce(h,'') !~ '^[0-9a-f]{64}$' or octet_length(p_data::text)>6000 then
    raise exception 'invalid grant' using errcode='42501'; end if;
 if p_action='issue' then
   select * into a from icetak_engineering.agents where token_hash=h for share;
 else
   select * into s from icetak_engineering.developer_sessions d where
    case p_action when 'code' then d.code_hash=h and d.code_until>tm
      when 'refresh' then d.refresh_hash=h and d.refresh_until>tm
      when 'resolve' then d.access_hash=h and d.access_until>tm
      when 'revoke' then d.refresh_hash=h or d.access_hash=h end for update;
   if not found or (p_action<>'resolve' and s.client_id is distinct from client) then
    raise exception 'invalid grant' using errcode='42501'; end if;
   if p_action='revoke' then
     delete from icetak_engineering.developer_sessions where id=s.id;
     return '{}'::jsonb;
   end if;
   select * into a from icetak_engineering.agents where id=s.agent_id and token_hash=s.grant_hash for share;
 end if;
 if a.id is null or a.expires_at<=tm or a.revoked_at is not null or not ('module:developer-mcp'=any(a.resources)) then
   raise exception 'inactive grant' using errcode='42501'; end if;
 perform icetak_engineering.agent_call(a.token_hash,'context','{}');
 if p_action='resolve' then
   -- Internal hash relay for this authenticated request only. Never returned over HTTP.
   return jsonb_build_object('grant_hash',a.token_hash);
 elsif p_action='issue' then
   if length(coalesce(client,'')) not between 1 and 200 or coalesce(p_data->>'challenge','') !~ '^[A-Za-z0-9_-]{43}$'
      or coalesce(p_data->>'code_hash','') !~ '^[0-9a-f]{64}$' or length(coalesce(p_data->>'redirect','')) not between 1 and 500
    then raise exception 'invalid authorization' using errcode='22023'; end if;
   delete from icetak_engineering.developer_sessions where agent_id=a.id and coalesce(refresh_until,code_until)<=tm;
   if (select count(*) from icetak_engineering.developer_sessions where agent_id=a.id and created_at>tm-interval '3 minutes')>=10
    then raise exception 'authorization limit' using errcode='55000'; end if;
   insert into icetak_engineering.developer_sessions(agent_id,grant_hash,client_id,redirect_uri,challenge,code_hash,code_until)
   values(a.id,h,client,p_data->>'redirect',p_data->>'challenge',p_data->>'code_hash',tm+interval '2 minutes');
 else
   if (p_action='code' and (s.challenge is distinct from p_data->>'challenge' or s.redirect_uri is distinct from p_data->>'redirect'))
     or coalesce(p_data->>'access_hash','') !~ '^[0-9a-f]{64}$' or coalesce(p_data->>'refresh_hash','') !~ '^[0-9a-f]{64}$'
     or p_data->>'access_hash'=p_data->>'refresh_hash' or h in (p_data->>'access_hash',p_data->>'refresh_hash') then
       raise exception 'invalid exchange' using errcode='42501'; end if;
   update icetak_engineering.developer_sessions set code_hash=null,access_hash=p_data->>'access_hash',refresh_hash=p_data->>'refresh_hash',
      access_until=least(tm+interval '30 minutes',a.expires_at),refresh_until=least(tm+interval '7 days',a.expires_at) where id=s.id;
   return jsonb_build_object('expires_in',floor(extract(epoch from least(tm+interval '30 minutes',a.expires_at)-tm)));
 end if;
 return '{}'::jsonb;
end $$;
revoke all on function icetak_engineering.developer_session(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function icetak_engineering.developer_session(text,jsonb) to service_role;
create function public.icetak_engineering_session(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select icetak_engineering.developer_session(p_action,p_data);
$$;
revoke all on function public.icetak_engineering_session(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.icetak_engineering_session(text,jsonb) to service_role;

-- Optional owner connector bridge. A prepared intent is never an approval.
-- One receipt may be consumed once, even if the provider response is lost.
create table icetak_engineering.provider_consumptions (
 agent_id uuid not null, request_id uuid not null, actor_uid uuid not null,
 release_id uuid references icetak_engineering.releases, step_id text,
 claimed_at timestamptz not null default clock_timestamp(),
 primary key(agent_id,request_id), foreign key(agent_id,request_id)
  references icetak_engineering.agent_receipts(agent_id,request_id),
 unique(release_id,step_id)
);
alter table icetak_engineering.provider_consumptions enable row level security;
revoke all on icetak_engineering.provider_consumptions from public,anon,authenticated,service_role;
create trigger immutable_provider_consumption before update or delete on icetak_engineering.provider_consumptions
 for each row execute function icetak_engineering.immutable_event();
create trigger preserve_provider_consumption before truncate on icetak_engineering.provider_consumptions
 for each statement execute function icetak_engineering.immutable_event();

create function icetak_engineering.claim_provider(p_agent uuid,p_request uuid,p_digest text,p_release uuid,p_step text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=icetak_engineering.require_owner(); receipt icetak_engineering.agent_receipts%rowtype;
 t icetak_engineering.tasks%rowtype; rel icetak_engineering.releases%rowtype;
 op text; pending jsonb; k text; confirmed jsonb;
begin
 select * into receipt from icetak_engineering.agent_receipts where agent_id=p_agent and request_id=p_request and action='dev_prepare_change';
 if not found or receipt.request->>'digest' is distinct from p_digest or not exists(
  select from icetak_engineering.agents a where a.id=p_agent and a.owner_uid=u and a.revoked_at is null and a.expires_at>clock_timestamp())
 then raise exception 'provider request invalid' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(receipt.task_id::text,0));
 select * into t from icetak_engineering.tasks where id=receipt.task_id and owner_uid=u for update;
 if not found or t.session_id::text is distinct from receipt.request->>'session_id'
  or not exists(select from icetak_engineering.agent_tasks b where b.task_id=t.id and b.agent_id=p_agent)
  then raise exception 'stale provider request' using errcode='42501'; end if;
 op:=receipt.request->>'operation'; k:=receipt.request->>'resource';
 if op in ('branch','commit','pull_request') then
  if p_release is not null or p_step is not null or t.status not in ('working','testing')
   or t.version::text is distinct from receipt.request->>'version'
   or not icetak_engineering.lease_guard(t.id,t.session_id,receipt.request->'tokens')
   or t.detail->>'branch' is distinct from 'dev/'||t.id::text then
    raise exception 'isolated provider branch and live leases required' using errcode='55000'; end if;
 elsif op in ('migration','edge_deploy','worker_deploy') then
  -- A separate owner release task holds the production fence, never the agent.
  perform pg_advisory_xact_lock(1836934951,3);
  perform pg_advisory_xact_lock(1836934951,4);
  select * into rel from icetak_engineering.releases where id=p_release and actor_uid=u for update;
  pending:=rel.detail->'pending';
  if rel.id is null or rel.state<>'applying' or p_step is null or pending->>'id' is distinct from p_step
    or pending->>'target' is distinct from k or pending->>'digest' is distinct from p_digest
    or pending->>'kind' is distinct from replace(op,'_deploy','')
    or not exists(select from icetak_engineering.resource_leases l join icetak_engineering.release_events e
      on e.release_id=rel.id and e.version=rel.version and e.request->>'action'='authorize_step'
      where l.resource_key='release:production' and l.task_id=rel.task_id and l.session_id=rel.session_id
       and l.fence::text=e.request->'tokens'->>'release:production' and l.expires_at>clock_timestamp())
    then raise exception 'owner release step required' using errcode='55000'; end if;
  select r.result->'review' into confirmed from icetak_engineering.agent_receipts r
   where r.agent_id=p_agent and r.task_id=t.id and r.action='dev_release' and r.request->>'session_id'=t.session_id::text
    and r.created_at>=receipt.created_at and r.created_at>clock_timestamp()-interval '30 minutes'
   order by r.created_at desc limit 1;
  if t.status not in ('ready_for_review','finished') or confirmed is null or confirmed->>'head' is distinct from t.detail->>'commit_sha'
   or confirmed->>'pr' is distinct from rel.plan->>'pr' or confirmed->>'base_sha' is distinct from rel.plan->>'base_sha'
   or confirmed->>'head' is distinct from rel.plan->>'reviewed_head'
   or rel.detail->>'last_sha' is distinct from rel.plan->>'target_sha'
   then raise exception 'reviewed source and completed merge required' using errcode='55000'; end if;
 else
  raise exception 'rollback uses owner recovery workflow' using errcode='42501';
 end if;
 insert into icetak_engineering.provider_consumptions(agent_id,request_id,actor_uid,release_id,step_id)
 values (p_agent,p_request,u,p_release,p_step);
 return jsonb_build_object('claimed',true,'operation',op,'resource',k,'digest',p_digest,
   'task_id',t.id,'branch',t.detail->>'branch','base_sha',coalesce(t.detail->>'current_base_sha',t.detail->>'base_sha'),
   'release_id',p_release,'step_id',p_step,'target_sha',rel.plan->>'target_sha');
end $$;
revoke all on function icetak_engineering.claim_provider(uuid,uuid,text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function icetak_engineering.claim_provider(uuid,uuid,text,uuid,text) to authenticated;
create function public.icetak_engineering_claim_provider(p_agent uuid,p_request uuid,p_digest text,p_release uuid default null,p_step text default null)
returns jsonb language sql security invoker set search_path='' as $$
 select icetak_engineering.claim_provider(p_agent,p_request,p_digest,p_release,p_step);
$$;
revoke all on function public.icetak_engineering_claim_provider(uuid,uuid,text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.icetak_engineering_claim_provider(uuid,uuid,text,uuid,text) to authenticated;
-- Owner readback is deliberately a projection, not an export of requests,
-- OAuth grants, session IDs, lease tokens or arbitrary private payloads.
create function icetak_engineering.developer_activity()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=icetak_engineering.require_owner(); activity jsonb;
begin
 select coalesce(jsonb_agg(q),'[]') into activity from (
   select r.created_at,r.task_id,r.request_id,r.agent_id,r.action,a.label,t.status,pc.claimed_at,t.detail->>'title' as title,
     r.result->'task'->'detail'->>'summary' as summary,r.result->'task'->'detail'->>'next_action' as next_action,
     r.result->'task'->'detail'->>'commit_sha' as commit_sha,r.result->'task'->'detail'->>'rollback' as rollback,
     r.result->'task'->'detail'->'evidence' as evidence,r.result->'review'->'check_ids' as ci,r.result->'review'->'pr' as pr,
     r.result->>'state' as state,r.result->>'operation' as operation,r.result->>'digest' as digest,
     r.result->>'resource' as resource,r.result->>'branch' as branch,r.request->>'target_agent_id' as recipient,
     r.request->>'prevention' as prevention
   from icetak_engineering.agent_receipts r
   join icetak_engineering.tasks t on t.id=r.task_id
   join icetak_engineering.agents a on a.id=r.agent_id
   left join icetak_engineering.provider_consumptions pc on pc.agent_id=r.agent_id and pc.request_id=r.request_id
   where t.owner_uid=u and a.owner_uid=u and r.action in
    ('dev_verify','dev_release','dev_checkout','dev_handoff','dev_prepare_change','dev_record_lesson')
   order by r.created_at desc,r.request_id limit 50) q;
 return jsonb_build_object('activity',activity,'limit',50,'observed_at',statement_timestamp());
end $$;
revoke all on function icetak_engineering.developer_activity() from public,anon,authenticated,service_role;
grant execute on function icetak_engineering.developer_activity() to authenticated;
create function public.icetak_engineering_dev_activity()
returns jsonb language sql stable security invoker set search_path='' as $$
 select icetak_engineering.developer_activity();
$$;
revoke all on function public.icetak_engineering_dev_activity() from public,anon,authenticated,service_role;
grant execute on function public.icetak_engineering_dev_activity() to authenticated;

commit;
