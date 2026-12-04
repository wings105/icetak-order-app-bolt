begin;

do $test$ declare q jsonb;w jsonb;r jsonb;t date:=(now() at time zone 'Asia/Kuala_Lumpur')::date;i jsonb;u numeric;v jsonb;begin
 w:='{"smart_scheduling_mode":"auto","delivery":"spx","items":[{"k":"acrylic","size":"A7 Mini","qty":1,"review":"No Review"},{"k":"edible","size":"A5","style":"Round / Bulat","qty":2,"review":"Need Review"},{"k":"wafer","size":"6.5 inch","qty":1,"review":"No Review"},{"k":"burnaway","size":"Edible 5 inch • Wafer 6.5 inch","style":"Round / Bulat","qty":1,"customization":{"shape":"Round / Bulat","layers":{"edible":{"size":"5 inch"},"wafer":{"size":"6.5 inch"}}}},{"k":"mirror","size":"A7 Mini","qty":1},{"k":"printed","size":"1 pc","qty":1,"review":"Need Review"}]}';
 q:=public.icetak_smart_all_draft_plan(w,'spx','Kelantan','15000',t+30);
 if q->>'canConfirm'<>'true' or jsonb_array_length(q->'itemPlans')<>6 or q#>>'{selected,subtotalSen}'<>'9700' then raise exception 'wrong mixed price %',q#>'{selected}';end if;
 r:=public.icetak_smart_priced_work(w,q);
 if r#>>'{items,3,price}'<>'24' or r#>>'{items,5,process}'<>'Pre-order' then raise exception 'wrong burnaway / printed price %',r;end if;
 if public.icetak_smart_product_unit_price('{"k":"edible","size":"A5","qty":1,"review":"Need Review"}','Urgent')<>14 or public.icetak_smart_product_unit_price('{"k":"wafer","size":"A4","qty":1,"review":"Need Review"}','Urgent')<>14 or public.icetak_smart_product_unit_price('{"k":"mirror","size":"A5 Large","qty":1}','Urgent')<>18 then raise exception 'wrong urgent matrix';end if;
 begin perform public.icetak_smart_product_unit_price('{"k":"printed","size":"1 pc","qty":1}','Urgent');raise exception 'expected rejection';exception when others then if sqlerrm<>'smart_invalid_process' then raise;end if;end;
 begin perform public.icetak_smart_product_unit_price('{"k":"acrylic","size":"A7 Mini","qty":1,"seller_deal_price":10}','Urgent');raise exception 'expected rejection';exception when others then if sqlerrm<>'smart_ineligible_item' then raise;end if;end;
 i:=q#>'{itemPlans,1}';v:=public.icetak_smart_retime_schedule(i,now(),true,now()+interval '2 days');
 if v->>'waitingReview'<>'false' or v#>>'{selected,dispatchStart}'<i#>>'{selected,dispatchStart}' then raise exception 'review retime failed';end if;
 if has_function_privilege('anon','public.icetak_smart_all_draft_plan(jsonb,text,text,text,date)','execute') then raise exception 'unsafe grant';end if;
end $test$;
select 'PASS mixed product price/ETA, burnaway layers, printed rule, urgent matrix, custom deal guard, review retime, ACL' result;

rollback;
