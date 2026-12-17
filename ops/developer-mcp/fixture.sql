-- Disposable PostgreSQL only. Model non-engineering dependencies without real data.
create table public.icetak_roadmap_items(id uuid primary key,title text,status text,progress int,priority text,priority_rank int,updated_at timestamptz,is_public boolean);
create table public.icetak_roadmap_updates(item_id uuid references public.icetak_roadmap_items,body text,kind text,is_public boolean,created_by uuid);
create schema cron;
create table cron.job(jobid bigint,jobname text,active boolean);
create table cron.job_run_details(jobid bigint,runid bigint,status text,start_time timestamptz,end_time timestamptz,command text,return_message text);
create table public.clickup_task_sync_queue(status text,updated_at timestamptz,last_error text);
create schema supabase_migrations;
create table supabase_migrations.schema_migrations(version text);
insert into cron.job values(1,'sync',true),(2,'other',true);
insert into cron.job_run_details values(1,1,'failed',now(),now(),'sensitive','sensitive');
insert into public.clickup_task_sync_queue values('failed',now(),'sensitive');
insert into public.icetak_roadmap_items values('12345678-bbbb-4222-a222-123456789abc','Hub','testing',90,'p0',1,now(),false),
('12345678-bbbb-4222-a222-123456789abe','private task','testing',80,'p1',2,now(),false);
