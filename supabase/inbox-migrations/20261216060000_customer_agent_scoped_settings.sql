-- PostgREST preloads safeupdate on the authenticator connection. Keep it
-- enabled. Scope each settings write to the locked row and expected version.
-- Preserve the rest of the installed routines and their ACLs.
do $migration$
declare
 target regprocedure;
 original text;
 revised text;
 entry record;
begin
 for entry in select * from (values
  ('public.icetak_agent_media(text,jsonb,text)',
    $old$vision_limit=coalesce((p_data->>'vision_limit')::int,cfg.vision_limit);$old$,
    $new$vision_limit=coalesce((p_data->>'vision_limit')::int,cfg.vision_limit)
     where singleton is true and revision=cfg.revision returning * into strict cfg;$new$),
  ('public.icetak_customer_agent(text,jsonb,text)',
    'changed_at=clock_timestamp(),actor=p_actor returning * into cfg;',
    'changed_at=clock_timestamp(),actor=p_actor
    where singleton is true and revision=cfg.revision returning * into strict cfg;'),
  ('public.icetak_agent_handoff(text,jsonb,text)',
    'model_version=model_version+1 returning * into cfg;',
    'model_version=model_version+1
    where singleton is true and model_version=cfg.model_version returning * into strict cfg;')
 ) as patch(signature,old_fragment,new_fragment)
 loop
   target:=entry.signature::regprocedure;
   original:=pg_get_functiondef(target);
   if position(entry.new_fragment in original)>0 then continue;end if;
   if cardinality(string_to_array(original,entry.old_fragment))<>2 then
     raise exception 'Check installed body of % before updating settings',target;
   end if;
   revised:=replace(original,entry.old_fragment,entry.new_fragment);
   execute revised;
 end loop;
end $migration$;

CREATE OR REPLACE FUNCTION customer_agent.save_order_options(p_data jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 cfg customer_agent.control;
 opts jsonb;
 trial jsonb;
begin
 select * into strict cfg from customer_agent.control where singleton is true for update;
 -- Service-only rehearsal through the same PostgREST session as the panel.
 -- No top-level revision, so an older server must also refuse to persist it.
 if p_data ? 'preview' then
   if p_data ? 'revision' or jsonb_typeof(p_data->'preview') is distinct from 'object'
      or (p_data->'preview') ? 'preview' then return '{"error":"INVALID_PREVIEW"}';end if;
   begin
     trial:=customer_agent.save_order_options(p_data->'preview',p_actor);
     if not (trial ? 'error') and trial is distinct from
       (select to_jsonb(c) from customer_agent.control c where c.singleton) then
       raise exception 'Settings readback mismatch';
     end if;
     raise exception using errcode='ZC001',message='PREVIEW_ROLLBACK';
   exception when sqlstate 'ZC001' then
     if sqlerrm<>'PREVIEW_ROLLBACK' or trial is null then raise;end if;
     if (select to_jsonb(c) from customer_agent.control c where c.singleton) is distinct from to_jsonb(cfg)
       then raise exception 'Settings rollback mismatch';end if;
     if trial ? 'error' then return trial;end if;
     return jsonb_build_object('preview_only',true,'settings',trial);
   end;
 end if;
 if cfg.revision is distinct from (p_data->>'revision')::int then return '{"error":"STALE_SETTINGS"}';end if;
 opts:=coalesce(p_data->'order_options',cfg.order_options);
 if jsonb_typeof(opts->'history') is distinct from 'boolean'
    or jsonb_typeof(opts->'buttons') is distinct from 'boolean'
    or jsonb_typeof(opts->'intake') is distinct from 'boolean'
    or jsonb_typeof(opts->'autoPay') is distinct from 'boolean'
    or jsonb_typeof(opts->'autoCash') is distinct from 'boolean'
    or jsonb_typeof(opts->'cashLimit') is distinct from 'number'
    or (opts->>'cashLimit')::numeric not between 0 and 5000
    or (opts->>'buttons'='true' and opts->>'intake'='false')
    or (opts->>'buttons'='false' and (opts->>'autoCash'='true' or opts->>'autoPay'='true'))
    or (opts->>'autoCash'='true' and (opts->>'cashLimit')::numeric<=0)
 then raise exception 'invalid order options';end if;
 update customer_agent.control set order_options=opts
   where singleton is true and revision=cfg.revision returning * into strict cfg;
 return public.icetak_agent_media('save',p_data,p_actor);
end $function$;
