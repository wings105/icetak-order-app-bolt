-- Private, opt-in iCetak connector event. The installed ClickUp webhook is unchanged.
CREATE TABLE IF NOT EXISTS mcp_internal.roi_event_config (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 active_after timestamptz NOT NULL DEFAULT statement_timestamp()
);
INSERT INTO mcp_internal.roi_event_config(singleton) VALUES(true) ON CONFLICT DO NOTHING;
REVOKE ALL ON mcp_internal.roi_event_config FROM PUBLIC, anon, authenticated;
ALTER TABLE mcp_internal.roi_event_config ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.icetak_mcp_roi_delivery_enabled()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $fn$
  SELECT coalesce((SELECT enabled FROM mcp_internal.roi_event_config WHERE singleton),false)
$fn$;
REVOKE ALL ON FUNCTION public.icetak_mcp_roi_delivery_enabled() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.icetak_mcp_roi_delivery_enabled() TO service_role;

CREATE TABLE IF NOT EXISTS mcp_internal.roi_event_pairs (
 task_id text NOT NULL,
 comment_id text NOT NULL,
 stage_id uuid NOT NULL UNIQUE REFERENCES public.clickup_webhook_events(id),
 event_id uuid NOT NULL UNIQUE REFERENCES public.icetak_mcp_events(id),
 PRIMARY KEY(task_id,comment_id)
);
REVOKE ALL ON mcp_internal.roi_event_pairs FROM PUBLIC, anon, authenticated;
ALTER TABLE mcp_internal.roi_event_pairs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION mcp_internal.capture_roi_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE
 active_since timestamptz; stage public.clickup_webhook_events;
 proposed text[]; result_event public.icetak_mcp_events; ref constant text:='roi:order-list:18375902';
 stage_field constant text:='01cec4ef-a30b-443d-a43a-9ab09835b78c';
 mention constant text:='ee4abff1-afd9-4657-b41e-ce9d51e9bca9';
BEGIN
 IF new.list_id <> '18375902' OR new.webhook_id <> 'native' OR new.event_type <> 'taskUpdated'
   OR new.event_key NOT LIKE 'native:%' OR new.task_id !~ '^[a-z0-9]{4,32}$'
   OR NOT ((new.changed_field='custom_field' AND new.custom_field_id=stage_field AND new.after_value=to_jsonb(mention) AND new.before_value IS DISTINCT FROM new.after_value)
       OR new.changed_field='comment') THEN RETURN new; END IF;
 SELECT active_after INTO active_since
 FROM mcp_internal.roi_event_config WHERE singleton AND enabled;
 IF active_since IS NULL THEN RETURN new; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.icetak_mcp_subscriptions s JOIN public.admin_users a ON a.auth_user_id=s.owner_id AND a.role='owner' AND a.is_active
     WHERE s.active AND s.expires_at>now() AND s.order_reference=ref) THEN RETURN new; END IF;
 -- Match against the newest Production Stage signal, not merely the newest transition to Mention.
 PERFORM pg_advisory_xact_lock(8110261106);
 SELECT s.* INTO stage FROM public.clickup_webhook_events s
 WHERE s.task_id=new.task_id AND s.list_id='18375902' AND s.webhook_id='native'
    AND s.event_type='taskUpdated' AND s.event_key LIKE 'native:%'
    AND s.changed_field='custom_field' AND s.custom_field_id=stage_field
    AND s.received_at BETWEEN greatest(active_since,now()-interval '5 minutes') AND now()+interval '5 seconds'
 ORDER BY s.received_at DESC,s.id DESC LIMIT 1;
 IF stage.id IS NULL OR stage.history_id !~ '^[A-Za-z0-9_-]{4,64}$'
    OR stage.after_value IS DISTINCT FROM to_jsonb(mention) OR stage.before_value IS NOT DISTINCT FROM stage.after_value
    OR lower(coalesce(stage.current_status,'')) IN ('','complete','closed','cancelled','canceled','cancel order','print alamat','edible image -printing')
    OR EXISTS (SELECT 1 FROM mcp_internal.roi_event_pairs p WHERE p.stage_id=stage.id)
 THEN RETURN new; END IF;
 SELECT array_agg(id ORDER BY id) INTO proposed
 FROM (
   SELECT DISTINCT h#>>'{comment,id}' id
   FROM public.clickup_webhook_events e
   CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(e.raw_payload->'history_items')='array' THEN e.raw_payload->'history_items' ELSE '[]'::jsonb END) h
   WHERE e.task_id=new.task_id AND e.list_id='18375902' AND e.webhook_id='native'
     AND e.event_type='taskUpdated' AND e.event_key LIKE 'native:%' AND e.changed_field='comment'
     AND e.received_at BETWEEN greatest(active_since,stage.received_at-interval '5 minutes') AND least(stage.received_at+interval '2 minutes',now()+interval '5 seconds')
     AND h->>'field'='comment' AND (h->'before' IS NULL OR h->'before'='null'::jsonb)
     AND h#>>'{comment,parent}'=stage.task_id AND h->>'after'=h#>>'{comment,id}'
     AND h#>>'{comment,id}' ~ '^[0-9]{4,30}$' AND h#>>'{user,id}' ~ '^[1-9][0-9]{0,19}$'
     AND h#>>'{user,id}'=h#>>'{comment,user,id}'
     AND length(h#>>'{comment,text_content}') BETWEEN 4 AND 1800
     AND h#>>'{comment,text_content}' ~* '(^|[^[:alnum:]_#])#roi([^[:alnum:]_]|$)'
     AND h#>>'{comment,text_content}' !~* '\[ROI-(REQ|RUN):'
     AND NOT EXISTS (SELECT 1 FROM mcp_internal.roi_event_pairs p WHERE p.task_id=stage.task_id AND p.comment_id=h#>>'{comment,id}')
   LIMIT 2
 ) candidates;
 IF coalesce(cardinality(proposed),0)<>1 THEN RETURN new; END IF;
 INSERT INTO public.icetak_mcp_events(name,task_id,order_reference,brief_revision,confirmed_at)
 VALUES('roi.mention_requested',stage.task_id,ref,'roi:'||stage.history_id,stage.received_at)
 ON CONFLICT(task_id,brief_revision) DO NOTHING RETURNING * INTO result_event;
 IF result_event.id IS NULL THEN RETURN new; END IF;
 INSERT INTO mcp_internal.roi_event_pairs(task_id,comment_id,stage_id,event_id)
 VALUES(stage.task_id,proposed[1],stage.id,result_event.id);
 INSERT INTO public.icetak_mcp_deliveries(subscription_id,event_id)
 SELECT s.id,result_event.id FROM public.icetak_mcp_subscriptions s
 JOIN public.admin_users a ON a.auth_user_id=s.owner_id AND a.role='owner' AND a.is_active
 WHERE s.active AND s.expires_at>now() AND s.order_reference=ref
 ON CONFLICT DO NOTHING;
 -- Native pg_net submits after COMMIT; don't block or modify ClickUp. Existing dispatcher may retry failures.
 PERFORM mcp_internal.dispatch();
 RETURN new;
EXCEPTION WHEN OTHERS THEN
 -- A connector problem must not lose the upstream ClickUp diagnostic or production event.
 RAISE WARNING 'ROI connector capture failed (SQLSTATE %).',SQLSTATE;
 RETURN new;
END $fn$;
REVOKE ALL ON FUNCTION mcp_internal.capture_roi_event() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER icetak_mcp_roi_event_capture AFTER INSERT ON public.clickup_webhook_events
 FOR EACH ROW WHEN (NEW.list_id='18375902' AND NEW.event_type='taskUpdated' AND NEW.webhook_id='native' AND (NEW.changed_field='comment' OR (NEW.changed_field='custom_field' AND NEW.custom_field_id='01cec4ef-a30b-443d-a43a-9ab09835b78c'))) EXECUTE FUNCTION mcp_internal.capture_roi_event();
