create table public.edible_template_submission (
 id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
 operation text not null check (operation in ('inspect','submit')), claimed boolean not null default false
);
alter table public.edible_template_submission enable row level security;
revoke all on public.edible_template_submission from public,anon,authenticated;
grant select,update on public.edible_template_submission to service_role;
create unique index edible_single_submission on public.edible_template_submission(operation) where operation='submit';