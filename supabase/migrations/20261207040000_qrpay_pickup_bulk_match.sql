
-- QRPay multi-order pickup matching: owner-confirmed, exact total, single customer.
create or replace function public.finance_admin_qrpay_bulk_candidates(p_transaction_id text,p_query text default null)
returns jsonb language sql stable security definer set search_path='' as $$
with tx as (
 select u.transaction_id, coalesce(nullif(q.identity_phone,''),nullif(j.matched_phone,'')) phone
 from public.unmatched_payment_transactions u
 left join public.qrpay_ai_jobs j on j.transaction_id=u.transaction_id
 left join finance.qrpay_payment_controls q on q.transaction_id=u.transaction_id
 where u.transaction_id=p_transaction_id and u.provider in ('duitnow','qrpay','qrpay_ai')
 and coalesce(q.workflow_state,'active')<>'ignored'
 and not exists(select 1 from public.payment_transactions p where p.transaction_id=u.transaction_id)
 limit 1
), matching_customers as (
 select distinct coalesce(m.merged_into_id,m.id) master_id
 from public.customers c join public.customer_master m on m.id=c.customer_master_id cross join tx
 where (nullif(btrim(p_query),'') is null and tx.phone is not null and
  regexp_replace(coalesce(c.phone,''),'[^0-9]','','g')=regexp_replace(tx.phone,'[^0-9]','','g'))
 or (nullif(btrim(p_query),'') is not null and (
 c.name ilike '%'||btrim(p_query)||'%' or m.display_name ilike '%'||btrim(p_query)||'%'
 or (length(regexp_replace(p_query,'[^0-9]','','g'))>=3 and
 regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') like '%'||regexp_replace(p_query,'[^0-9]','','g')||'%')
 or exists(select 1 from public.orders o where o.customer_id=c.id and coalesce(o.order_no,o.order_id) ilike '%'||btrim(p_query)||'%')
 ))
), eligible as (
 select o.id order_id,coalesce(o.order_no,o.order_id) order_no, o.total amount,o.status,o.created_at,
 coalesce(m.merged_into_id,m.id) customer_master_id,
 coalesce(nullif(cm.display_name,''),nullif(c.name,''),'Customer') customer_name,
 coalesce(nullif(cm.primary_phone_normalized,''),c.phone) phone
 from public.orders o join public.customers c on c.id=o.customer_id
 join public.customer_master m on m.id=c.customer_master_id
 join public.customer_master cm on cm.id=coalesce(m.merged_into_id,m.id)
 join matching_customers mc on mc.master_id=cm.id
 where lower(coalesce(o.delivery_method,o.delivery,'')) like '%pickup%'
 and o.pickup_collected_at is null
 and lower(coalesce(o.status,'')) not in ('cancelled','canceled','completed','collected','delivered','shipped')
 and lower(coalesce(o.payment_status,'')) in ('pending','unpaid','cash_counter','unpaid_counter','pay_at_pickup','')
 and lower(coalesce(o.payment,'')) not in ('paid','partial payment')
 and o.payment_transaction_id is null and o.total>0
 and not exists(select 1 from public.payment_transactions pt where pt.order_id=o.id)
 and not exists(select 1 from finance.payment_allocations a where a.order_id=o.id and a.status='allocated')
 order by o.created_at desc limit 200
)
select jsonb_build_object('candidates',coalesce(jsonb_agg(to_jsonb(eligible) order by customer_name,created_at desc),'[]'::jsonb)) from eligible;
$$;
revoke all on function public.finance_admin_qrpay_bulk_candidates(text,text) from public,anon,authenticated;
grant execute on function public.finance_admin_qrpay_bulk_candidates(text,text) to service_role;

create or replace function public.finance_admin_qrpay_bulk_match(p_transaction_id text,p_order_ids uuid[],p_actor text,p_confirm_customer boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_tx text:=nullif(btrim(p_transaction_id),'');
 v_actor text:=coalesce(nullif(btrim(p_actor),''),'admin1');
 v_u public.unmatched_payment_transactions%rowtype;
 v_pc public.pickup_checkouts%rowtype;
 v_job public.qrpay_ai_jobs%rowtype;
 v_master uuid; v_ids uuid[]; v_count integer; v_total numeric;
 v_master_count integer; v_checkout jsonb; v_result jsonb; v_finance bigint;
 v_name text; v_phone text; v_order_numbers jsonb;
 v_class_before bigint; v_sales bigint;
begin
 if v_tx is null or not coalesce(p_confirm_customer,false) then raise exception 'Confirm customer and transaction before bulk match'; end if;
 if coalesce(cardinality(p_order_ids),0)<2 or cardinality(p_order_ids)>200 or cardinality(p_order_ids)<>cardinality(array(select distinct unnest(p_order_ids))) or array_position(p_order_ids,null) is not null then raise exception 'Select 2 to 200 unique orders'; end if;
 select array_agg(x order by x) into v_ids from unnest(p_order_ids) x;
 perform pg_advisory_xact_lock(hashtextextended('qrpay-correction:'||v_tx,0));
 select pc.* into v_pc from public.pickup_checkouts pc where pc.transaction_id=v_tx and pc.status='paid' for update;
 if found then
   if (select array_agg(po.order_id order by po.order_id) from public.pickup_checkout_orders po where po.checkout_id=v_pc.id)=v_ids then
     return jsonb_build_object('success',true,'duplicate',true,'checkoutId',v_pc.id,'checkoutNo',v_pc.checkout_no,'amount',v_pc.total_amount,'orderCount',cardinality(v_ids));
   end if;
   raise exception 'Transaction already linked to a different pickup bundle';
 end if;
 select * into v_u from public.unmatched_payment_transactions where transaction_id=v_tx for update;
 if not found or v_u.provider not in ('duitnow','qrpay','qrpay_ai') or v_u.amount<=0 then raise exception 'Unmatched QR payment not found'; end if;
 if exists(select 1 from public.payment_transactions where transaction_id=v_tx) then raise exception 'Transaction already matched'; end if;
 if exists(select 1 from finance.qrpay_payment_controls where transaction_id=v_tx and workflow_state='ignored') then raise exception 'Reopen ignored payment before matching'; end if;
 if exists(select 1 from public.qrpay_order_drafts where transaction_id=v_tx and lower(coalesce(status,'')) not in ('cancelled','canceled','rejected','expired')) then raise exception 'Transaction has a linked draft; resolve it before bulk match'; end if;
 if exists(select 1 from public.payment_sessions where transaction_id=v_tx and status='matched') then raise exception 'Payment already reserved by matched session'; end if;
 select * into v_job from public.qrpay_ai_jobs where transaction_id=v_tx for update;
 if found and (v_job.status='processing' or v_job.order_id is not null) then raise exception 'Payment is being processed or already assigned; refresh first'; end if;
 perform 1 from public.orders where id=any(v_ids) order by id for update;
 select count(*),count(distinct coalesce(m.merged_into_id,m.id)),round(sum(o.total),2),
 (array_agg(coalesce(m.merged_into_id,m.id)))[1],
 jsonb_agg(coalesce(o.order_no,o.order_id) order by coalesce(o.order_no,o.order_id))
 into v_count,v_master_count,v_total,v_master,v_order_numbers
 from public.orders o join public.customers c on c.id=o.customer_id join public.customer_master m on m.id=c.customer_master_id
 where o.id=any(v_ids)
 and lower(coalesce(o.delivery_method,o.delivery,'')) like '%pickup%'
 and o.pickup_collected_at is null
 and lower(coalesce(o.status,'')) not in ('cancelled','canceled','completed','collected','delivered','shipped')
 and lower(coalesce(o.payment_status,'')) in ('pending','unpaid','cash_counter','unpaid_counter','pay_at_pickup','')
 and lower(coalesce(o.payment,'')) not in ('paid','partial payment')
 and o.payment_transaction_id is null and o.total>0
 and not exists(select 1 from public.payment_transactions pt where pt.order_id=o.id)
 and not exists(select 1 from finance.payment_allocations a where a.order_id=o.id and a.status='allocated');
 if v_count<>cardinality(v_ids) or v_master_count<>1 then raise exception 'Select unpaid pickup orders belonging to one customer only'; end if;
 if v_total is distinct from round(v_u.amount,2) then raise exception 'Selected total must equal the QR payment exactly'; end if;
 if exists(select 1 from public.pickup_checkouts pc join public.pickup_checkout_orders po on po.checkout_id=pc.id where po.order_id=any(v_ids) and po.active_reservation and pc.status='awaiting_payment' and pc.expires_at>now() and (select array_agg(px.order_id order by px.order_id) from public.pickup_checkout_orders px where px.checkout_id=pc.id and px.active_reservation) is distinct from v_ids) then raise exception 'Selected orders are reserved in another active pickup checkout; review it first'; end if;
 select display_name,primary_phone_normalized into v_name,v_phone from public.customer_master where id=v_master;
 select id,classification_account_id into v_finance,v_class_before from finance.transactions where external_reference=v_tx or bank_reference=v_tx order by id limit 1 for update;
 if v_finance is null then raise exception 'Bank ledger transaction not found'; end if;
 if not exists(select 1 from finance.transactions where id=v_finance and status='posted' and reconciliation_status='unmatched' and amount=v_u.amount) then raise exception 'Bank ledger is not an unmatched payment of the expected amount'; end if;
 if exists(select 1 from finance.payment_allocations where transaction_id=v_finance and status='allocated') then raise exception 'Ledger payment already allocated'; end if;
 v_checkout:=public.icetak_create_pickup_checkout_internal(v_master,v_ids,'qrpay','admin_crm',v_actor);
 v_result:=public.icetak_finalize_pickup_checkout((v_checkout->>'checkoutId')::uuid,v_tx,v_u.amount,v_u.provider,v_u.sender_name,v_actor,
 coalesce(v_u.raw_payload,v_u.raw,'{}'::jsonb)||jsonb_build_object('paid_at',coalesce(v_u.paid_at,v_u.created_at),'source','qrpay_daily_bulk_match','verified_by',v_actor,'matched_phone',v_phone,'matched_customer_name',v_name));
 if coalesce((v_result->>'ok')::boolean,false) is not true or (v_result->>'financeTransactionId')::bigint is distinct from v_finance then raise exception 'Pickup bundle finalization failed'; end if;
 select id into v_sales from finance.accounts where code='4000-SALES';
 if v_class_before is distinct from v_sales and exists(select 1 from finance.journal_entries where transaction_id=v_finance and status='posted') then
   perform finance.reclassify_transaction_journal(v_finance,v_actor);
 end if;
 update public.qrpay_ai_jobs set status='completed',completed_at=now(),locked_at=null,last_error=null,
 matched_phone=v_phone,matched_customer_name=v_name,matched_customer_master_id=v_master,
 match_reason='manual_admin_bulk_match',order_id=null,order_no=null,
 evidence=coalesce(evidence,'{}'::jsonb)||jsonb_build_object('pickup_checkout_id',v_result->>'checkoutId','pickup_checkout_no',v_result->>'checkoutNo','order_ids',to_jsonb(v_ids),'order_numbers',v_order_numbers,'finance_transaction_id',v_finance,'actor',v_actor),updated_at=now()
 where transaction_id=v_tx;
 update public.admin_order_reviews set status='created',completed_at=now(),approved_at=coalesce(approved_at,now()),last_error=null,
 evidence=coalesce(evidence,'{}'::jsonb)||jsonb_build_object('pickup_checkout_id',v_result->>'checkoutId','order_numbers',v_order_numbers,'actor',v_actor),updated_at=now()
 where transaction_id=v_tx or qrpay_job_id=v_job.id;
 -- Keep original bank payload in the canonical payment and remove the now-resolved inbox entry.
 delete from public.unmatched_payment_transactions where id=v_u.id;
 insert into finance.audit_log(actor,action,entity_type,entity_id,after_data)
 values(v_actor,'qrpay_bulk_match','transaction',v_finance::text,jsonb_build_object('transaction_id',v_tx,'checkout_id',v_result->>'checkoutId','order_numbers',v_order_numbers,'amount',v_total));
 return v_result||jsonb_build_object('success',true,'orderCount',cardinality(v_ids),'orderNumbers',v_order_numbers);
end;
$$;
revoke all on function public.finance_admin_qrpay_bulk_match(text,uuid[],text,boolean) from public,anon,authenticated;
grant execute on function public.finance_admin_qrpay_bulk_match(text,uuid[],text,boolean) to service_role;
