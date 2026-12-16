\set ON_ERROR_STOP on
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin begin perform public.icetak_engineering_manager_context(); raise exception 'staff accepted'; exception when insufficient_privilege then raise notice 'PASS: nonowner denied'; end; end $$;
reset role;
do $$ begin if has_function_privilege('anon','public.icetak_engineering_manager_context()','execute') or has_function_privilege('service_role','public.icetak_engineering_manager_context()','execute') then raise exception 'unexpected grant'; end if; raise notice 'PASS: anon/service denied'; end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$ declare d jsonb; a uuid:=gen_random_uuid(); begin
 d:=public.icetak_engineering_manager_context(); if d->'complete'<>'true' or d->'dispatch_available'<>'false' then raise exception 'bad context'; end if; raise notice 'PASS: owner bounded advisory context';
 perform public.icetak_engineering_agent_admin('create',a,'Manager synthetic',repeat('f',64),array['module:manager-test'],clock_timestamp()+interval '1 hour');
 d:=public.icetak_engineering_manager_context(); if not exists(select 1 from jsonb_array_elements(d->'agents') x where x->>'id'=a::text and x->'enabled'='true' and not(x?'token_hash')) then raise exception 'roster enrollment not visible or secret leaked'; end if; raise notice 'PASS: enrollment visible without credential hash';
 perform public.icetak_engineering_agent_admin('revoke',a);
 d:=public.icetak_engineering_manager_context(); if not exists(select 1 from jsonb_array_elements(d->'agents') x where x->>'id'=a::text and x->'enabled'='false') then raise exception 'revocation not visible'; end if; raise notice 'PASS: revoke visible';
end $$;
rollback;
