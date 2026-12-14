begin;
set local role service_role;
do $test$
declare
 test_key text:='QA template '||gen_random_uuid();
 qa_input jsonb:=jsonb_build_object('kind','prompt','channel','whatsapp','version',0,'original',test_key,'answer','QA text '||gen_random_uuid());
 row_data jsonb; faq_id uuid; actor text:='wording-qa'; v int;
begin
 row_data:=public.icetak_agent_wording_save(actor,qa_input);
 if row_data->>'version' is distinct from '1' then raise exception 'no first version';end if;
 if public.icetak_agent_wording_save(actor,qa_input)->>'error' is distinct from 'STALE' then raise exception 'missed stale write';end if;
 if exists(select from jsonb_array_elements(public.icetak_agent_wording('shopee')) t where t->>'original'=test_key)
    or not exists(select from jsonb_array_elements(public.icetak_agent_wording('whatsapp')) t where t->>'original'=test_key and t->>'answer'=qa_input->>'answer' and t->>'current'='true')
    then raise exception 'wrong channel';end if;
 row_data:=public.icetak_agent_wording_save(actor,qa_input||jsonb_build_object('version',1,'answer',test_key));
 if row_data->>'version' is distinct from '2' or
    (select count(*) from jsonb_array_elements(public.icetak_agent_wording('whatsapp')) t where t->>'original'=test_key)<>2
    then raise exception 'missing undo history';end if;
 row_data:=public.reply_knowledge_save('save',actor,jsonb_build_object('draft',jsonb_build_object('title',test_key,'answer',test_key,'channels',jsonb_build_array('whatsapp'),'source','QA')));
 faq_id:=(row_data->>'id')::uuid;
 row_data:=public.reply_knowledge_save('publish',actor,jsonb_build_object('id',faq_id,'version',row_data->'version'));
 qa_input:=qa_input||jsonb_build_object('kind','faq','id',faq_id,'version',row_data->'version');
 row_data:=public.icetak_agent_wording_save(actor,qa_input);
 v:=(row_data->>'version')::int;
 if not exists(select from public.reply_knowledge where id=faq_id and published_version=v and published->>'answer'=qa_input->>'answer' and draft=published)
   or (select count(*) from public.reply_knowledge_events where article_id=faq_id)<>4 then raise exception 'FAQ not published atomically'; end if;
 perform public.reply_knowledge_save('save',actor,jsonb_build_object('id',faq_id,'version',v,'draft','{}'::jsonb));
 if public.icetak_agent_wording_save(actor,qa_input||jsonb_build_object('version',v,'original',qa_input->>'answer','answer',test_key))->>'error' is distinct from 'DRAFT'
 then raise exception 'overwrote draft'; end if;
end $test$;
rollback;
