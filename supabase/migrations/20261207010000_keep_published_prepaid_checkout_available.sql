-- Published prepaid links stay usable after a draft save resets the workflow status.
create or replace function public.icetak_customer_confirm_smart_checkout(p_customer_token text,p_customer jsonb,p_delivery text,p_expected_version integer,p_schedule jsonb)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare d public.qrpay_order_drafts%rowtype; work jsonb; result jsonb;
begin
 select * into d from public.qrpay_order_drafts where customer_review_token=p_customer_token for update;
 if not found then raise exception 'draft_not_found'; end if;
 if d.order_id is not null or (d.payment_required and d.customer_status in ('confirmed','awaiting_payment')) then
   return public.icetak_customer_confirm_checkout(p_customer_token,p_customer,p_delivery,p_expected_version,'customer-link');
 end if;
 if p_expected_version is null or d.version<>p_expected_version then raise exception 'quote_changed'; end if;
 if d.admin_approved_at is null or (d.status<>'ready_customer' and not (d.status='pending_admin' and d.customer_status='ready')) or d.customer_status not in ('ready','not_sent') or d.payment_mode<>'prepaid' or not d.payment_required or d.payment_status<>'unpaid' or d.source_type='qrpay_payment' or d.combine_with_order_id is not null then raise exception 'smart_ineligible_draft'; end if;
 if p_delivery not in ('spx','jnt','ninja') or p_schedule->>'delivery' is distinct from p_delivery or p_schedule->>'canConfirm' is distinct from 'true' then raise exception 'smart_schedule_unavailable'; end if;
 work:=public.icetak_smart_priced_work(d.working_draft,p_schedule);
 update public.qrpay_order_drafts set working_draft=work where id=d.id;
 result:=public.icetak_customer_confirm_checkout(p_customer_token,p_customer,p_delivery,p_expected_version,'customer-link');
 insert into public.qrpay_order_draft_events(draft_id,event_type,actor,before_data,after_data,metadata) values(d.id,'smart_schedule_locked','customer-link',d.working_draft,work,jsonb_build_object('schedule',p_schedule));
 return result;
end $$;
revoke all on function public.icetak_customer_confirm_smart_checkout(text,jsonb,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.icetak_customer_confirm_smart_checkout(text,jsonb,text,integer,jsonb) to service_role;
