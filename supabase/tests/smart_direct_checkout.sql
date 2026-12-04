begin;

do $test$ declare items jsonb;q jsonb;q2 jsonb;p jsonb;r jsonb;again jsonb;oid uuid;t date:=(now() at time zone 'Asia/Kuala_Lumpur')::date;req uuid:=gen_random_uuid();begin
 items:='[{"k":"acrylic","title":"Acrylic Cake Topper","size":"A7 Mini","style":"Gold","qty":1,"price":0.01,"review":"No Review","process":"Urgent"},{"k":"edible","title":"Edible Image","size":"A5","style":"Round / Bulat","qty":1,"price":0.01,"review":"Need Review","process":"Urgent"},{"k":"printed","title":"Cake Topper","size":"1 pc","qty":1,"price":0.01,"review":"Need Review","process":"Pre-order"}]';
 q:=public.icetak_direct_checkout_quote(items,'spx','Kelantan','15000',t+30);
 if q->>'status'<>'ok' or q->>'totalSen'<>'3850' or q#>>'{items,0,unitPrice}'<>'12' then raise exception 'wrong direct authoritative quote %',q;end if;
 q2:=public.icetak_direct_checkout_quote(items,'spx','Kelantan','15000',null);
 if q2->>'risk'<>'no_deadline' or q2->>'requiredDate' is not null then raise exception 'null deadline failed';end if;
 p:=jsonb_build_object('checkout_request_id',req,'customer',jsonb_build_object('name','QA Synthetic Smart Direct','phone','60100000000','address_line1','Lot 123 Jalan QA Synthetic Test','city','Kota Bharu','state','Kelantan','postcode','15000'),'items',items,'date_need',t+30,'delivery','spx','payment','QR Pay','total',0.01,'consent',true,'notify_whatsapp',false);
 begin perform public.icetak_direct_checkout_confirm(p,'00000000000000000000000000000000',false);raise exception 'expected rejection';exception when others then if sqlerrm<>'quote_changed' then raise;end if;end;
 r:=public.icetak_direct_checkout_confirm(p,q->>'fingerprint',false);oid:=(r->>'order_db_id')::uuid;
 if (r->>'total')::numeric<>38.50 or (select count(*) from public.order_items where order_id=oid)<>3 or (select payment_status from public.orders where id=oid) not in ('unpaid','pending') then raise exception 'bad direct creation %',r;end if;
 again:=public.icetak_direct_checkout_confirm(p,q->>'fingerprint',false);if again->>'order_db_id'<>oid::text or again->>'duplicate'<>'true' then raise exception 'duplicate direct creation %',again;end if;
 update public.orders set payment_status='paid',payment_verified_at=now() where id=oid;
 if (select count(*) from public.smart_acrylic_order_schedules where order_id=oid)<>3 then raise exception 'missing per item paid schedules';end if;
 if has_table_privilege('anon','public.smart_direct_checkout_receipts','select') or has_function_privilege('anon','public.icetak_direct_checkout_commit_internal(jsonb,text,boolean,text)','execute') then raise exception 'unsafe grants';end if;
end $test$;
select 'PASS direct trusted price, no deadline, stale quote, order creation, duplicate guard, paid per-item schedules, ACL' result;

rollback;
