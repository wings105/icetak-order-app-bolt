"""Run the Roi native event migration against disposable local Postgres only."""
from pathlib import Path
import os
import subprocess

root = Path(__file__).resolve().parents[2]
migration = root / "supabase/migrations/20261209154238_icetak_mcp_roi_mention_event_disabled.sql"
if os.environ.get("PGHOST") not in {"127.0.0.1", "::1"} or os.environ.get("PGDATABASE") != "roi_event_throwaway":
    raise SystemExit("Refusing non-local or non-disposable database")
guard = r"""
DO $guard$ BEGIN
  IF current_database()<>'roi_event_throwaway' OR inet_server_addr() NOT IN ('127.0.0.1'::inet, '::1'::inet)
  THEN RAISE EXCEPTION 'Refusing non-local test database'; END IF;
END $guard$;
"""
role_setup = r"""
DO $roles$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $roles$;
"""
setup = r"""
BEGIN;
CREATE SCHEMA roi_event_fixture;
CREATE TABLE roi_event_fixture.clickup_webhook_events(id uuid DEFAULT gen_random_uuid() PRIMARY KEY, task_id text, history_id text,list_id text,webhook_id text,event_type text,event_key text,changed_field text, custom_field_id text,after_value jsonb,before_value jsonb,received_at timestamptz DEFAULT now(),current_status text,raw_payload jsonb DEFAULT '{}');
CREATE TABLE roi_event_fixture.icetak_mcp_events(id uuid DEFAULT gen_random_uuid() PRIMARY KEY, name text,task_id text,order_reference text,brief_revision text,confirmed_at timestamptz,UNIQUE(task_id,brief_revision));
CREATE TABLE roi_event_fixture.icetak_mcp_subscriptions(id text PRIMARY KEY,owner_id text,active bool,expires_at timestamptz,order_reference text);
CREATE TABLE roi_event_fixture.icetak_mcp_deliveries(subscription_id text,event_id uuid, PRIMARY KEY(subscription_id,event_id));
CREATE TABLE roi_event_fixture.admin_users(auth_user_id text,role text,is_active bool);
CREATE TABLE roi_event_fixture.dispatch_count(n int);
CREATE FUNCTION roi_event_fixture.dispatch() RETURNS int LANGUAGE sql AS 'INSERT INTO roi_event_fixture.dispatch_count VALUES(1) RETURNING 1';
"""
checks = r"""CREATE FUNCTION roi_event_fixture.stage(t text,tag jsonb default '"ee4abff1-afd9-4657-b41e-ce9d51e9bca9"'::jsonb,ld text default '18375902')
RETURNS void LANGUAGE sql AS $f$ INSERT INTO roi_event_fixture.clickup_webhook_events(task_id,history_id,list_id,webhook_id,event_type,event_key,changed_field,custom_field_id,after_value,before_value,received_at,current_status)
 VALUES(t,'stage'||t||substr(md5(tag::text),1,5),ld,'native','taskUpdated','native:stage'||t,'custom_field','01cec4ef-a30b-443d-a43a-9ab09835b78c',tag,'"other"'::jsonb,clock_timestamp(),'design edible image') $f$;
CREATE FUNCTION roi_event_fixture.comment(t text,c text,txt text, usr text default '3877299')
RETURNS void LANGUAGE sql AS $f$ INSERT INTO roi_event_fixture.clickup_webhook_events(task_id,history_id,list_id,webhook_id,event_type,event_key,changed_field,received_at,current_status,raw_payload)
 VALUES(t,'comment'||c,'18375902','native','taskUpdated','native:comment'||c,'comment',clock_timestamp(),'design edible image',jsonb_build_object('history_items',jsonb_build_array(jsonb_build_object('field','comment','before',null,'after',c,'user',jsonb_build_object('id',usr),'comment',jsonb_build_object('id',c,'user',jsonb_build_object('id',usr),'text_content',txt,'parent',t))))) $f$;
INSERT INTO roi_event_fixture.admin_users VALUES ('ownA','owner',true),('staff','staff',true);
INSERT INTO roi_event_fixture.icetak_mcp_subscriptions VALUES ('subRoi','ownA',true,now()+interval '1 day','roi:order-list:18375902'),('subAuto','ownA',true,now()+interval '1 day','IC260101-1001'),('subStaff','staff',true,now()+interval '1 day','roi:order-list:18375902');
DO $test$ BEGIN
 PERFORM roi_event_fixture.comment('zdisa','100001','test #Roi');
 PERFORM roi_event_fixture.stage('zdisa');
 IF EXISTS(SELECT FROM roi_event_fixture.icetak_mcp_deliveries) THEN RAISE EXCEPTION 'disabled still sends'; END IF;
 UPDATE roi_event_fixture.roi_event_config SET enabled=true,active_after=clock_timestamp();
 PERFORM roi_event_fixture.comment('zorder1','100002','semak status #Roi');
 PERFORM roi_event_fixture.stage('zorder1');
 PERFORM roi_event_fixture.stage('zorder2');
 PERFORM roi_event_fixture.comment('zorder2','100003','#Roi test','2002');
 PERFORM roi_event_fixture.comment('zorder3','100004','#Roi test');
 PERFORM roi_event_fixture.comment('zorder3','100005','#Roi test');
 PERFORM roi_event_fixture.stage('zorder3');
 PERFORM roi_event_fixture.stage('zorder4','"ee4abff1-afd9-4657-b41e-ce9d51e9bca9"'::jsonb,'99999');
 PERFORM roi_event_fixture.comment('zorder4','100006','#Roi test');
 PERFORM roi_event_fixture.stage('zorder5','"cf6c7fe3-fc62-4b83-a33c-9bd0859e71aa"'::jsonb);
 PERFORM roi_event_fixture.comment('zorder5','100007','#Roi test');
 PERFORM roi_event_fixture.comment('zorder6','100008','other#Roi test');
 PERFORM roi_event_fixture.stage('zorder6');
 PERFORM roi_event_fixture.comment('zorder7','100009','#Roi test [ROI-REQ:100009]');
 PERFORM roi_event_fixture.stage('zorder7');
 PERFORM roi_event_fixture.comment('zorder1','100002','semak status #Roi');
 PERFORM roi_event_fixture.stage('zorder1');
 IF (SELECT count(*) FROM roi_event_fixture.icetak_mcp_events)<>2 THEN RAISE EXCEPTION 'scoped event count wrong'; END IF;
 IF (SELECT count(*) FROM roi_event_fixture.icetak_mcp_deliveries WHERE subscription_id='subRoi')<>2 OR (SELECT count(*) FROM roi_event_fixture.icetak_mcp_deliveries)<>2 THEN RAISE EXCEPTION 'wrong audience'; END IF;
 IF (SELECT count(*) FROM roi_event_fixture.dispatch_count)<>2 THEN RAISE EXCEPTION 'trigger not dispatched exactly once'; END IF;
 IF EXISTS (SELECT FROM roi_event_fixture.icetak_mcp_events WHERE name<>'roi.mention_requested' OR order_reference<>'roi:order-list:18375902' OR task_id NOT IN ('zorder1','zorder2')) THEN RAISE EXCEPTION 'wrong event'; END IF;
END $test$;
SELECT 'PASS: fenced subscriptions, both pair orders, duplicate, ambiguous, wrong list/stage, disabled, footer, same-account' AS result;
ROLLBACK;
"""
source = migration.read_text().replace("mcp_internal.", "roi_event_fixture.").replace("public.", "roi_event_fixture.")
subprocess.run(["psql", "--no-psqlrc", "-v", "ON_ERROR_STOP=1"],
               input=guard + setup + role_setup + source + checks,
               text=True, check=True)
