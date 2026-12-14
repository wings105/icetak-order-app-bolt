-- Synthetic rows only. Exercise the installed verifier with transaction-local
-- tables so the actual message triggers, jobs and control row never fire.
begin;
create temp table test_messages (like public.messages including defaults);
create temp table test_jobs (like customer_agent.jobs including defaults);
create temp table test_events (like customer_agent.events including defaults);
do $test$
declare
 source_code text;
 thread uuid:=gen_random_uuid(); offer uuid:=gen_random_uuid(); ref uuid:=gen_random_uuid();
 j customer_agent.jobs; r jsonb; ph text:='601000000000'; sender text:=gen_random_uuid()::text; sent text:=gen_random_uuid()::text;
 opts jsonb:='{"buttons":true,"intake":true}'; chat jsonb:=jsonb_build_object('identities',jsonb_build_array(jsonb_build_object('channel','whatsapp','phone',ph)),'revision','test');
begin
 select pg_get_functiondef('customer_agent.match_offer(text,customer_agent.jobs,jsonb,jsonb,jsonb)'::regprocedure) into source_code;
 source_code:=replace(replace(source_code,'customer_agent.match_offer','pg_temp.test_match'),'public.messages','pg_temp.test_messages');
 source_code:=replace(replace(source_code,'from customer_agent.jobs','from pg_temp.test_jobs'),'customer_agent.events','pg_temp.test_events');
 execute source_code;
 j.message_id:=ref;j.conversation_id:=thread;j.provider_key:=sender;j.revision:=1;j.result:='{"action":"checkout","acceptedRevision":"test"}';
 insert into test_messages(conversation_id,channel,direction,sender_type,message_type,status,source,recipient_phone,provider_message_id,created_at)
 values(thread,'whatsapp','outbound','system','text','sent','external_webhook:icetak-automation',ph,sent,now()-interval '10 seconds');
 insert into test_messages(id,conversation_id,channel,direction,sender_type,message_type,status,sender_phone,provider_message_id,raw_payload,created_at)
 values(ref,thread,'whatsapp','inbound','customer','text','received',ph,sender,jsonb_build_object('data',jsonb_build_object('raw',jsonb_build_object('message',
 jsonb_build_object('context',jsonb_build_object('id',sent),'interactive',jsonb_build_object('button_reply',jsonb_build_object('id','ico:'||offer||':ok')))))),now());
 insert into test_jobs(id,conversation_id,message_id,channel,provider_key,revision,state,due,result,receipt)
 values(offer,thread,gen_random_uuid(),'whatsapp',gen_random_uuid()::text,1,'sent',now(),'{"buttons":true,"cart":{},"quote":{}}',sent);
 r:=pg_temp.test_match('read',j,chat,'{}',opts);
 if r->>'choice' is distinct from 'ok' then raise exception 'choice % %', r->>'choice',r->>'error';end if;
 r:=pg_temp.test_match('accept',j,chat,'{}',opts);
 if r->>'offer_id' is distinct from offer::text then raise exception 'accept %',r->>'error';end if;
 if pg_temp.test_match('receipt',j,chat,'{}',opts)->>'allowed' is distinct from 'true' then raise exception 'receipt';end if;
 update test_messages set raw_payload=jsonb_set(raw_payload,'{data,raw,message,context,id}','"wrong"') where id=ref;
 if pg_temp.test_match('accept',j,chat,'{}',opts) ? 'offer' then raise exception 'wrong parent';end if;
 update test_messages set raw_payload=jsonb_set(raw_payload,'{data,raw,message,context,id}',to_jsonb(sent)),sender_phone='601000000001' where id=ref;
 if pg_temp.test_match('accept',j,chat,'{}',opts) ? 'offer' then raise exception 'wrong sender';end if;
 update test_messages set sender_phone=ph where id=ref;
 update test_jobs set updated_at=now()-interval '16 minutes' where id=offer;
 if pg_temp.test_match('accept',j,chat,'{}',opts) ? 'offer' then raise exception 'expired';end if;
end $test$;
rollback;
