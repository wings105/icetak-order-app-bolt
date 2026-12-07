
-- Unmatch a pickup bundle without voiding the actual incoming bank transaction.
create or replace function public.finance_admin_qrpay_bulk_unmatch(p_checkout_id uuid,p_reason text,p_actor text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_pc public.pickup_checkouts%rowtype; v_pt public.payment_transactions%rowtype;
 v_u public.unmatched_payment_transactions%rowtype; v_f finance.transactions%rowtype;
 v_actor text:=coalesce(nullif(btrim(p_actor),''),'admin1');
 v_reason text:=nullif(btrim(p_reason),''); v_tx text; v_ids uuid[]; v_count integer; v_id uuid; v_unclassified bigint; v_sync_id bigint;
begin
 if v_reason is null or length(v_reason)>500 then raise exception 'An unmatch reason (max 500 characters) is required'; end if;
 select transaction_id into v_tx from public.pickup_checkouts where id=p_checkout_id;
 if v_tx is null then raise exception 'Pickup bundle not found'; end if;
 perform pg_advisory_xact_lock(hashtextextended('qrpay-correction:'||v_tx,0));
 select * into v_pc from public.pickup_checkouts where id=p_checkout_id for update;
 if v_pc.status='cancelled' and v_pc.metadata->>'unmatch_reason' is not null then return jsonb_build_object('success',true,'duplicate',true,'transactionId',v_tx); end if;
 if v_pc.status<>'paid' or v_pc.payment_method<>'qrpay' then raise exception 'Only paid QR pickup bundles can be unmatched'; end if;
 select * into v_pt from public.payment_transactions where transaction_id=v_tx and payment_session_id=v_pc.payment_session_id and order_id is null for update;
 if not found or v_pt.provider not in ('duitnow','qrpay','qrpay_ai') or v_pt.amount is distinct from v_pc.total_amount then raise exception 'Canonical payment mismatch';end if;
 select array_agg(po.order_id order by po.order_id),count(*) into v_ids,v_count from public.pickup_checkout_orders po where po.checkout_id=v_pc.id and po.status='allocated';
 if v_count<2 then raise exception 'Not a multi-order allocation';end if;
 perform 1 from public.orders where id=any(v_ids) order by id for update;
 if exists(select 1 from public.orders o where o.id=any(v_ids) and (o.pickup_collected_at is not null or lower(coalesce(o.fulfillment_stage,'')) in ('collected','delivered','shipped') or lower(coalesce(o.status,'')) in ('completed','collected','delivered','shipped','cancelled','canceled') or o.payment_transaction_id is distinct from v_tx or o.payment_status<>'paid')) then raise exception 'An order has been collected, shipped, cancelled or changed; manual review required';end if;
 if exists(select 1 from public.pickup_handover_orders ho where ho.order_id=any(v_ids)) or exists(select 1 from public.shipments s where s.order_id=any(v_ids) and s.archived_at is null) then raise exception 'Handover or active shipment exists; manual review required';end if;
 select * into v_f from finance.transactions where id=v_pc.finance_transaction_id for update;
 if not found or v_f.status<>'posted' or v_f.amount is distinct from v_pt.amount or v_f.reconciliation_status not in ('matched','confirmed') then raise exception 'Finance transaction requires review';end if;
 if (select count(*) from finance.payment_allocations a where a.transaction_id=v_f.id and a.status='allocated' and a.order_id=any(v_ids))<>v_count or (select coalesce(sum(amount),0) from finance.payment_allocations a where a.transaction_id=v_f.id and a.status='allocated')<>v_pt.amount then raise exception 'Allocation mismatch; manual review required';end if;
 if exists(select 1 from public.payment_transactions pt where pt.order_id=any(v_ids)) or exists(select 1 from finance.payment_allocations a where a.order_id=any(v_ids) and a.status='allocated' and a.transaction_id<>v_f.id) then raise exception 'Other payments exist; manual review required';end if;
 select * into v_u from public.unmatched_payment_transactions where transaction_id=v_tx order by created_at desc limit 1 for update;
 if found and v_u.amount is distinct from v_pt.amount then raise exception 'Original incoming record amount mismatch';end if;
 -- Archive the payment and bundle snapshots in the audit before moving it back to unmatched.
 insert into finance.audit_log(actor,action,entity_type,entity_id,before_data,after_data)
 values(v_actor,'qrpay_bulk_unmatch','transaction',v_f.id::text,jsonb_build_object('checkout',to_jsonb(v_pc),'payment',to_jsonb(v_pt),'order_ids',to_jsonb(v_ids)),jsonb_build_object('reason',v_reason,'transaction_id',v_tx));
 update public.pickup_checkouts set status='cancelled',metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('unmatch_reason',v_reason,'unmatched_by',v_actor,'unmatched_at',now()),updated_at=now() where id=v_pc.id;
 update public.pickup_checkout_orders set status='released',active_reservation=false where checkout_id=v_pc.id;
 update public.payment_sessions set status='cancelled',transaction_id=null where id=v_pc.payment_session_id;
 update public.notification_queue set status='skipped',processed_at=now(),decision_reason='pickup_bundle_unmatched' where event_type='payment_received' and status in ('pending','processing') and payload->'vars'->>'pickup_checkout_no'=v_pc.checkout_no;
 delete from public.payment_transactions where id=v_pt.id;
 if v_u.id is null then
  insert into public.unmatched_payment_transactions(provider,transaction_id,amount,paid_at,sender_name,raw_payload,raw,created_at)
  values(v_pt.provider,v_tx,v_pt.amount,v_pt.paid_at,v_pt.sender_name,coalesce(v_pt.raw_payload,'{}'::jsonb),coalesce(v_pt.raw_payload,'{}'::jsonb),v_pt.created_at)
  returning * into v_u;
 end if;
 -- Canonical finance sync restores the unclassified incoming payment, reverses allocations and reopens reconciliation.
 v_sync_id:=finance.sync_operational_qrpay(v_tx,v_pt.provider,v_pt.amount,v_pt.paid_at,v_pt.sender_name,coalesce(v_u.raw_payload,v_u.raw,'{}'::jsonb),null,null,v_actor);
 if v_sync_id is distinct from v_f.id or not exists(select 1 from finance.transactions where id=v_f.id and status='posted' and reconciliation_status='unmatched' and amount=v_pt.amount and payment_session_id is null) or exists(select 1 from finance.payment_allocations where transaction_id=v_f.id and status='allocated') then raise exception 'Unmatch finance sync failed';end if;
 foreach v_id in array v_ids loop
  perform finance.recalculate_order_payment(v_id,v_actor);
  if exists(select 1 from public.orders where id=v_id and (payment_status='paid' or payment_transaction_id=v_tx)) then raise exception 'Unmatch order status failed';end if;
  insert into public.admin_audit(order_db_id,order_id,action,actor,payload)
  select id::text,coalesce(order_no,order_id),'qrpay_bulk_unmatch',v_actor,jsonb_build_object('transaction_id',v_tx,'checkout_id',v_pc.id,'reason',v_reason) from public.orders where id=v_id;
 end loop;
 update public.qrpay_ai_jobs set unmatched_payment_id=v_u.id,order_id=null,order_no=null,status='needs_review',completed_at=null,locked_at=null,last_error=null,match_reason='manual_admin_bulk_unmatch',updated_at=now() where transaction_id=v_tx;
 update public.admin_order_reviews set status='pending_admin',order_id=null,order_no=null,approved_at=null,completed_at=null,updated_at=now() where transaction_id=v_tx;
 return jsonb_build_object('success',true,'transactionId',v_tx,'orderCount',v_count,'amount',v_pt.amount);
end;
$$;
revoke all on function public.finance_admin_qrpay_bulk_unmatch(uuid,text,text) from public,anon,authenticated;
grant execute on function public.finance_admin_qrpay_bulk_unmatch(uuid,text,text) to service_role;
