begin;
select set_config('request.jwt.claim.sub',(select auth_user_id::text from public.admin_users where role='owner' and is_active limit 1),true);
set local role authenticated;
do $$ declare r jsonb; begin
 r:=public.icetak_openai_admin('snapshot','{}');
 if jsonb_array_length(r->'modules')<>7 then raise exception 'MODULE_INVENTORY_FAILED';end if;
 perform public.icetak_openai_admin('credit','{"request_id":"ce610f87-d2f0-45e0-bc17-0daec3281cce","kind":"topup","amount_usd":1.25,"occurred_at":"2026-12-03T00:00:00Z","source":"Rollback-only verification","note":"Synthetic"}');
 perform public.icetak_openai_admin('credit','{"request_id":"ce610f87-d2f0-45e0-bc17-0daec3281cce","kind":"topup","amount_usd":1.25,"occurred_at":"2026-12-03T00:00:00Z","source":"Rollback-only verification","note":"Synthetic"}');
 if (select count(*) from openai_control.credits where id='ce610f87-d2f0-45e0-bc17-0daec3281cce' and amount_usd=1.25)<>1 then raise exception 'CREDIT_DEDUPE_FAILED';end if;
 perform public.icetak_openai_admin('note','{"request_id":"014f792f-478f-4f6e-a122-401c6b1605b5","category":"note","title":"Temporary verification","content":"Rollback-only QA"}');
 perform public.icetak_openai_admin('note','{"request_id":"014f792f-478f-4f6e-a122-401c6b1605b5","category":"note","title":"Temporary verification","content":"Rollback-only QA"}');
 if (select count(*) from openai_control.notes where id='014f792f-478f-4f6e-a122-401c6b1605b5')<>1 then raise exception 'NOTE_DEDUPE_FAILED';end if;
 begin insert into openai_control.credits values(gen_random_uuid(),'topup',1,now(),'forbidden direct insert','','qa',now());raise exception 'DIRECT_WRITE_ALLOWED';exception when insufficient_privilege then null;end;
 perform public.icetak_openai_admin('rate','{"request_id":"026db27c-77c7-4e4a-a96c-13ef098ac7ec","model":"qa-only","input_per_million":1,"cached_per_million":0.5,"output_per_million":2,"source":"Rollback verification"}');
end $$;
set local role service_role;
select public.icetak_openai_record(jsonb_build_object('id','199836be-6d1b-490f-b74b-823723766bdc','module_id','clickup-order-brief','created_at',now(),'endpoint','/v1/responses','requested_model','qa-only','model','qa-only','status',200,'duration_ms',20,'instructions','QA system instructions','usage',jsonb_build_object('input_tokens',100,'output_tokens',50,'input_tokens_details',jsonb_build_object('cached_tokens',20))));
select public.icetak_openai_record(jsonb_build_object('id','199836be-6d1b-490f-b74b-823723766bdc','module_id','clickup-order-brief','created_at',now(),'endpoint','/v1/responses','requested_model','qa-only','model','qa-only','status',200,'duration_ms',20));
reset role;
do $$ begin
 if (select estimated_usd from openai_control.calls where id='199836be-6d1b-490f-b74b-823723766bdc')<>0.00019 then raise exception 'TOKEN_COST_FAILED';end if;
 if (select count(*) from openai_control.calls where id='199836be-6d1b-490f-b74b-823723766bdc')<>1 then raise exception 'CALL_DEDUPE_FAILED';end if;
end $$;
select set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
set local role authenticated;
do $$ begin
 begin perform public.icetak_openai_admin('snapshot','{}');raise exception 'UNAUTHORIZED_ALLOWED';exception when insufficient_privilege then null;end;
 if (select count(*) from openai_control.credits)>0 then raise exception 'RLS_FAILED';end if;
end $$;
rollback;
select 'OpenAI ledger, idempotency, token cost and access tests passed; QA rolled back' as verified;
