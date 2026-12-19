-- Unified Inbox (CRM), not Order System. No implicit grants or backfill.
create table if not exists public.crm_whatsapp_design_review_consent (
  identity_id uuid primary key references public.customer_identities(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  evidence_message_id uuid references public.messages(id) on delete set null,
  confirmed_at timestamptz not null,
  revoked_at timestamptz,
  revocation_evidence_message_id uuid references public.messages(id) on delete set null,
  check (revoked_at is null or revoked_at >= confirmed_at)
);
alter table public.crm_whatsapp_design_review_consent enable row level security;
revoke all on public.crm_whatsapp_design_review_consent from public, anon, authenticated;
grant select, insert, update on public.crm_whatsapp_design_review_consent to service_role;

-- Staff/owner process supplies evidence explicitly covering design reviews on
-- future orders. The endpoint does NOT infer that scope from message text.
create or replace function public.icetak_set_crm_design_review_consent(
  p_identity_id uuid, p_evidence_message_id uuid, p_revoke boolean default false
) returns boolean language plpgsql security invoker set search_path = ''
as $$
declare
  ident public.customer_identities%rowtype;
  observed_at timestamptz;
begin
  select * into ident from public.customer_identities
  where id = p_identity_id and channel = 'whatsapp' and is_verified is true for update;
  if not found then return false; end if;
  select coalesce(m.sent_at, case when m.is_history is false
    then coalesce(m.source_received_at,m.created_at) end) into observed_at
  from public.messages m join public.conversations c on c.id=m.conversation_id
  where m.id=p_evidence_message_id and m.direction='inbound' and m.channel='whatsapp'
    and c.channel='whatsapp' and c.customer_id=ident.customer_id
    and ((nullif(m.sender_bsuid,'') is not null and m.sender_bsuid=ident.external_id)
      or (nullif(m.sender_bsuid,'') is null and nullif(m.sender_phone,'') is not null
        and m.sender_phone=ident.normalized_phone))
    and m.created_at <= clock_timestamp();
  if not found or observed_at is null or observed_at > clock_timestamp() then return false; end if;
  if p_revoke is true then
    insert into public.crm_whatsapp_design_review_consent as saved
      (identity_id,customer_id,evidence_message_id,confirmed_at,revoked_at,revocation_evidence_message_id)
    values (ident.id,ident.customer_id,null,observed_at,observed_at,p_evidence_message_id)
    on conflict (identity_id) do update set revoked_at=observed_at, revocation_evidence_message_id=p_evidence_message_id
      where saved.customer_id=ident.customer_id and observed_at>=saved.confirmed_at
        and (saved.revoked_at is null or observed_at>saved.revoked_at);
  else
    insert into public.crm_whatsapp_design_review_consent as saved
      (identity_id,customer_id,evidence_message_id,confirmed_at,revoked_at)
    values (ident.id,ident.customer_id,p_evidence_message_id,observed_at,null)
    on conflict (identity_id) do update set
      evidence_message_id=excluded.evidence_message_id,confirmed_at=excluded.confirmed_at,revoked_at=null
      where saved.customer_id=ident.customer_id and observed_at>saved.confirmed_at
        and (saved.revoked_at is null or observed_at>saved.revoked_at);
  end if;
  return found;
end;
$$;
revoke all on function public.icetak_set_crm_design_review_consent(uuid,uuid,boolean) from public, anon, authenticated;
grant execute on function public.icetak_set_crm_design_review_consent(uuid,uuid,boolean) to service_role;
