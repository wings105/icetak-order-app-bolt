-- ORDER project only. Service-side deduplication; no names, phone numbers or chat text.
create table if not exists public.shopee_wa_clickup_note_claims (
  task_id text not null check (task_id ~ '^[A-Za-z0-9]{5,40}$'),
  order_sn text not null check (order_sn ~ '^[0-9]{6}[A-Z0-9]{8}$'),
  state text not null check (state in ('claimed','sent','seen')),
  created_at timestamptz not null default now(),
  primary key (task_id, order_sn)
);
alter table public.shopee_wa_clickup_note_claims enable row level security;
revoke all on public.shopee_wa_clickup_note_claims from public, anon, authenticated;
grant select, insert, update on public.shopee_wa_clickup_note_claims to service_role;
