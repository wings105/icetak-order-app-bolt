-- Run only on disposable PostgreSQL with phase 2/3/4/5 installed.
\set ON_ERROR_STOP on
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin begin perform public.icetak_engineering_monitor(); raise exception 'non-owner unexpectedly passed'; exception when insufficient_privilege then raise notice 'PASS: non-owner monitor denied'; end; end $$;
reset role;
do $$ begin if has_function_privilege('anon','public.icetak_engineering_monitor(text,text,integer,integer)','execute') or has_function_privilege('service_role','public.icetak_engineering_monitor(text,text,integer,integer)','execute') then raise exception 'unexpected monitor grant'; end if; raise notice 'PASS: anonymous/service direct execution denied'; end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$ declare d jsonb; begin
 d:=public.icetak_engineering_monitor(); if jsonb_typeof(d->'tasks')<>'array' or jsonb_typeof(d->'locks')<>'array' or jsonb_typeof(d->'releases')<>'array' then raise exception 'bad monitor shape'; end if; raise notice 'PASS: owner monitor shape';
 if jsonb_array_length(public.icetak_engineering_monitor(null,'a search that cannot exist',0,40)->'tasks')<>0 then raise exception 'search failed'; end if; raise notice 'PASS: server search';
 begin perform public.icetak_engineering_monitor(null,null,0,101); raise exception 'limit unexpectedly accepted'; exception when invalid_parameter_value then raise notice 'PASS: bounded pagination'; end;
 end $$;
rollback;
