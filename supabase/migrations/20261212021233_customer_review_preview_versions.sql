alter table public.customer_design_review_jobs
  add column previous_review_id uuid references public.customer_design_review_jobs(id);

create index customer_design_review_sent_versions
  on public.customer_design_review_jobs(task_id,sent_at desc) where sent_at is not null;

create index customer_design_review_previous_version
  on public.customer_design_review_jobs(previous_review_id) where previous_review_id is not null;

notify pgrst,'reload schema';
