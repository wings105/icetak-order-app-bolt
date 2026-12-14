-- Per-master choices are explicit and audited. No historical grant of credit.
create schema agent_orders;
revoke all on schema agent_orders from public,anon,authenticated;
grant usage on schema agent_orders to service_role;
create table agent_orders.preferences(
 master_id uuid primary key references public.customer_master(id),
 policy text not null check(policy in ('normal','trusted','prepaid','manual')),
 preferred text not null check(preferred in ('learn','pickup','courier','ask')),
 revision int not null, actor text not null, updated_at timestamptz not null default now()
);
create table agent_orders.audit(
 id uuid primary key default gen_random_uuid(),master_id uuid not null,
 actor text not null, action text not null, details jsonb not null,created_at timestamptz default now()
);
alter table agent_orders.preferences enable row level security;
alter table agent_orders.audit enable row level security;
revoke all on all tables in schema agent_orders from public,anon,authenticated;
grant select,insert,update on agent_orders.preferences to service_role;
grant select,insert on agent_orders.audit to service_role;
-- Only completed, settled orders. Count each product/variant once per order,
-- regardless of how many copies were printed. No historical wording or addresses.
create function public.icetak_agent_history(p_master uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
with orders as (
 select o.id,o.created_at,lower(coalesce(nullif(o.delivery_method,''),o.delivery,''))='pickup' pickup,
 o.pickup_collected_at,o.delivered_at,lower(coalesce(o.fulfillment_stage,'')) stage,
 o.payment_status,lower(coalesce(o.status,'')) status
 from public.orders o join public.customers c on c.id=o.customer_id
 where c.customer_master_id=p_master and o.created_at<=now()
 and lower(concat_ws(' ',o.status,o.admin_status,o.fulfillment_stage,o.payment_status))!~'cancel|batal|refund|void|reject'
), done as (
 select *,created_at>=now()-interval '90 days' recent from orders where created_at>=now()-interval '180 days'
 and payment_status='paid' and case when pickup then pickup_collected_at is not null else
 delivered_at is not null or stage in ('delivered','completed') or status in ('completed','delivered') end
), variants as (
 select distinct d.id,d.created_at,d.recent,case when i.k in ('edible','wafer','printed','mirror','acrylic','burnaway') then i.k else 'other' end k,
 case when i.size ~ '^(A[4567]( Mini| Standard| Large)?|[3-8](\.5)? inch|1 pc|Cupcake)$' then i.size end size,
 case when i.style in ('Round / Bulat','Square / Petak','Love Shape / Hati','Full Portrait','Full Landscape',
 'Gold','Silver','Black','Rose Gold','White','Clear / Transparent','Pink','Red','Green','Orange','Blue','Yellow','Custom Name','Happy Birthday') then i.style end style
 from done d join public.order_items i on i.order_id=d.id
), top_items as (
 select k,count(distinct id) filter(where recent) n90,count(distinct id) n180 from variants group by k
 order by n90 desc,n180 desc,k
), frequent as (
 select k,size,style,count(*) filter(where recent) n90,count(*) n180 from variants
 group by k,size,style order by n90 desc,n180 desc,k,size,style limit 5
), last_items as (
 select k,size,style from variants where id=(select id from done order by created_at desc,id desc limit 1)
 order by k,size,style limit 6
), stats as (
 select count(*) total180,count(*) filter(where recent) total90,
 count(*) filter(where pickup and recent) pickups,count(*) filter(where pickup) pickups180,
 (select pickup from done order by created_at desc,id desc limit 1) last_pickup,
 exists(select 1 from orders where pickup and payment_status is distinct from 'paid'
   and (pickup_collected_at is not null or payment_status='cash_counter' or stage in ('collected','ready_for_pickup'))) unsettled
 from done
)
select jsonb_build_object('id',cm.id,'policy',coalesce(p.policy,'normal'),'preferred',coalesce(p.preferred,'learn'),
 'revision',coalesce(p.revision,0),'counts',to_jsonb(stats),'candidate',stats.pickups>=3 and not stats.unsettled and not coalesce(cp.do_not_contact,false),
 'blocked',coalesce(cp.do_not_contact,false) or exists(select 1 from public.customer_identity_conflicts x
   where x.resolved_at is null and (x.existing_customer_master_id=cm.id or x.incoming_customer_master_id=cm.id)),
 'products',coalesce((select jsonb_agg(to_jsonb(v) order by n90 desc,n180 desc,k) from top_items v),'[]'),
 'variants',coalesce((select jsonb_agg(to_jsonb(v) order by n90 desc,n180 desc,k,size,style) from frequent v),'[]'),
 'last',coalesce((select jsonb_agg(to_jsonb(v)) from last_items v),'[]'))
from public.customer_master cm cross join stats left join agent_orders.preferences p on p.master_id=cm.id
left join public.customer_crm_profiles cp on cp.customer_master_id=cm.id
where cm.id=p_master and cm.status='active' and cm.merged_into_id is null
$$;
revoke all on function public.icetak_agent_history(uuid) from public,anon,authenticated;
grant execute on function public.icetak_agent_history(uuid) to service_role;

create function public.icetak_agent_preferences(p_updates jsonb,p_actor text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r jsonb; m uuid; h jsonb; saved int:=0;
begin
 if jsonb_array_length(p_updates) not between 1 and 50 or nullif(trim(p_actor),'') is null then raise exception 'invalid updates';end if;
 for r in select value from jsonb_array_elements(p_updates) order by value->>'id' loop
   m:=(r->>'id')::uuid;
   perform 1 from public.customer_master where id=m for update;
   h:=public.icetak_agent_history(m);
   if h is null or (h->>'revision')::int is distinct from (r->>'revision')::int then raise exception 'stale profile';end if;
   if r->>'policy'='trusted' and ((h->>'blocked')::boolean or not (h->>'candidate')::boolean) then raise exception 'not eligible';end if;
   insert into agent_orders.preferences(master_id,policy,preferred,revision,actor)
   values(m,r->>'policy',r->>'preferred',(r->>'revision')::int+1,p_actor)
   on conflict(master_id) do update set policy=excluded.policy,preferred=excluded.preferred,revision=excluded.revision,actor=excluded.actor,updated_at=now();
   insert into agent_orders.audit(master_id,actor,action,details) values(m,p_actor,'preference',
     jsonb_build_object('from',h->>'policy','old_preferred',h->>'preferred','to',r->>'policy','preferred',r->>'preferred','previous_revision',r->'revision'));
   saved:=saved+1;
 end loop;
 return jsonb_build_object('saved',saved);
end $$;
revoke all on function public.icetak_agent_preferences(jsonb,text) from public,anon,authenticated;
grant execute on function public.icetak_agent_preferences(jsonb,text) to service_role;

create function public.icetak_agent_candidates()
returns jsonb language sql stable security invoker set search_path='' as $$
 with ranked as (
 select c.customer_master_id m from public.orders o join public.customers c on c.id=o.customer_id
 where o.created_at>=now()-interval '90 days' and o.pickup_collected_at is not null and o.payment_status='paid'
 and c.customer_master_id is not null group by c.customer_master_id having count(*)>=3
 union select master_id from agent_orders.preferences where policy<>'normal'
 ), candidates as (
 select public.icetak_agent_history(m) h, coalesce(cm.admin_name_override,cm.display_name) as display_name, right(cm.primary_phone_normalized,4) suffix
 from ranked join public.customer_master cm on cm.id=m where cm.status='active' order by m limit 100
 )
 select coalesce(jsonb_agg(h||jsonb_build_object('name',display_name,'suffix',suffix) order by display_name),'[]') from candidates where h is not null
$$;
revoke all on function public.icetak_agent_candidates() from public,anon,authenticated;
grant execute on function public.icetak_agent_candidates() to service_role;

-- The quote is calculated again at the acceptance boundary. Only canonical
-- variants and a current, explicit customer deadline may enter auto approval.
create function public.icetak_agent_quote(p_cart jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare item jsonb; items jsonb:='[]'; k text; sz text; sty text; w text; q int; unit numeric; subtotal numeric:=0;
 method text:=p_cart->>'delivery'; need date:=(p_cart->>'date')::date; fee numeric; h jsonb; load text;
 v_local timestamp:=now() at time zone 'Asia/Kuala_Lumpur'; base date; latest date; eta date; ctx jsonb; plan jsonb; rev boolean;
begin
 if method is null or method not in ('pickup','jnt','ninja','spx') or need is null or need not between v_local::date and v_local::date+365
    or jsonb_typeof(p_cart->'items') is distinct from 'array' or jsonb_array_length(p_cart->'items') not between 1 and 6 then raise exception 'invalid cart';end if;
 fee:=case method when 'pickup' then 0 when 'spx' then 4.50 when 'jnt' then 5.90 else 6.90 end;
 if method='pickup' then
   select coalesce(jsonb_agg(work_date::text),'[]') into h from public.print_desk_holidays where work_date between v_local::date and v_local::date+400;
   load:=coalesce(public.icetak_smart_load_status()->>'load','busy');
   base:=public.icetak_smart_workday(v_local::date+case when v_local::time>=time '12:00' then 1 else 0 end,h,0);
 else
   ctx:=public.icetak_smart_product_context(method,p_cart->>'state',p_cart->>'postcode',now());
   if ctx is null then raise exception 'invalid region';end if;
 end if;
 for item in select value from jsonb_array_elements(p_cart->'items') loop
   k:=item->>'k';sz:=item->>'size';sty:=item->>'style';q:=(item->>'qty')::int;w:=trim(coalesce(item->>'wording',''));
   if k is null or sz is null or sty is null or q is null or q not between 1 and 50 or k not in ('acrylic','edible','wafer','mirror','printed')
     or (k in ('printed','acrylic','mirror') and (w='' or length(w)>80 or w~*'https?:|www\.|[[:cntrl:]]'))
     or (k in ('edible','wafer') and case when sz in ('A4','A5','A6') then sty not in ('Full Portrait','Full Landscape')
        else sz='Cupcake' or sty not in ('Round / Bulat','Square / Petak','Love Shape / Hati') end)
     or (k='acrylic' and sty not in ('Gold','Silver','Black','Rose Gold','White','Clear / Transparent','Pink','Red','Green','Orange','Yellow','Dark Blue','Light Blue','Gold Glitter','Silver Glitter','Lilac / Light Purple','Mirror Blue','Bronze'))
     or (k='printed' and sty not in ('Custom Name','Happy Birthday')) or (k='mirror' and sty<>'Gold') then raise exception 'invalid variant';end if;
   rev:=k in ('printed','mirror','acrylic') or coalesce((item->>'review')::boolean,true);
   item:=jsonb_build_object('k',k,'product_type',k,'size',sz,'style',sty,'wording',w,'custom_text',w,'qty',q,'process','Pre-order',
     'review',case when rev then 'Need Review' else 'No Review' end,'review_required',rev,
     'title',case k when 'printed' then 'Cake Topper' when 'edible' then 'Edible Image' when 'acrylic' then 'Acrylic Cake Topper' when 'wafer' then 'Wafer Paper Only' else 'Mirror Gold Artpaper' end);
   unit:=public.icetak_smart_product_unit_price(item,'Pre-order');
   if coalesce(unit,0)<=0 or unit is distinct from public.icetak_quick_order_price(k,'Pre-order',sz,sty,item->>'review') then raise exception 'price mismatch';end if;
   if method='pickup' then
     -- Conservative upper bound for production only. No fictitious destination.
     eta:=public.icetak_smart_workday(base,h,(case when k in ('acrylic','mirror') then 4 when rev then 3 else 1 end)
        +case when load='normal' then 0 when load='peak' then 2 else 1 end);
   else
     plan:=public.icetak_smart_product_plan(item,ctx,need,now(),'Pre-order');
     eta:=(plan#>>'{selected,arrivalEnd}')::date;
   end if;
   if eta is null then raise exception 'schedule unavailable';end if;
   latest:=greatest(latest,eta);
   subtotal:=subtotal+unit*q;
   items:=items||jsonb_build_array(item||jsonb_build_object('price',unit,'catalog_price',unit));
 end loop;
 return jsonb_build_object('items',items,'delivery',method,'delivery_fee',fee,'date_need',need,'estimate',latest,'safe',latest<=need,
   'total',subtotal+fee,'subtotal',subtotal,'state',p_cart->>'state','postcode',p_cart->>'postcode');
end $$;
revoke all on function public.icetak_agent_quote(jsonb) from public,anon,authenticated;
grant execute on function public.icetak_agent_quote(jsonb) to service_role;

create function public.icetak_agent_accept(p_event jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 offer jsonb:=p_event->'offer'; cart jsonb:=offer->'cart'; opts jsonb:=p_event->'options';
 mid uuid:=(cart->>'master')::uuid; thread uuid:=(p_event->>'conversation_id')::uuid;
 ref uuid:=(p_event->>'offer_id')::uuid; msg uuid:=(p_event->>'message_id')::uuid;
 v_phone text:=public.icetak_normalize_phone(p_event->>'phone'); actor text:='customer-agent:whatsapp';
 profile jsonb; q jsonb; work jsonb; created jsonb; snap jsonb; d public.qrpay_order_drafts;
 pickup boolean:=cart->>'delivery'='pickup'; auto_ok boolean; name text; sid jsonb; item jsonb; order_ref text;
 request_key text:='agent-offer:'||ref::text; media jsonb:=p_event->'media'; x jsonb; j int:=0;
begin
 if ref is null or msg is null or thread is null or nullif(p_event->>'provider_key','') is null or
   opts->>'buttons' is distinct from 'true' or p_event->>'choice' is distinct from 'ok' or
   coalesce(v_phone,'')!~'^60[1-9][0-9]{7,10}$' or mid is null or nullif(p_event->>'at','') is null or
   (p_event->>'at')::timestamptz not between now()-interval '15 minutes' and now()+interval '30 seconds' then raise exception 'invalid acceptance';end if;
 perform pg_advisory_xact_lock(hashtextextended('agent-accept:'||v_phone,0));
 select coalesce(admin_name_override,display_name) into name from public.customer_master
 where id=mid and status='active' and merged_into_id is null and primary_phone_normalized=v_phone for update;
 if not found or coalesce(trim(name),'')='' or exists(select 1 from public.customer_master where primary_phone_normalized=v_phone and id<>mid and status='active')
   or exists(select 1 from public.customers c where public.icetak_normalize_phone(c.phone)=v_phone and c.customer_master_id is distinct from mid) then raise exception 'identity mismatch';end if;
 if exists(select 1 from public.qrpay_order_drafts dr where dr.request_key='agent-offer:'||ref::text or
    (dr.evidence->>'provider_message_id'=p_event->>'provider_key' and dr.conversation_id=thread)) then return '{"duplicate":true}';end if;
 profile:=public.icetak_agent_history(mid);
 if profile is null or profile->>'policy'='manual' or profile->>'blocked' is distinct from 'false' or
    profile->>'revision' is distinct from cart->>'profileRevision' or (pickup and profile->>'policy'='prepaid') then raise exception 'profile changed'; end if;
 sid:=public.icetak_order_session_context(thread,v_phone);
 if nullif(cart->>'started','') is null or (cart->>'started')::timestamptz<greatest(coalesce((sid->>'opened_at')::timestamptz,'-infinity'),coalesce((sid->>'boundary_at')::timestamptz,'-infinity'),now()-interval '24 hours')
   or exists(select 1 from public.qrpay_order_drafts where (conversation_id=thread or customer_phone=v_phone)
     and status in ('pending_admin','ready_customer','change_requested','awaiting_payment','customer_confirmed','paid') and order_id is null)
   or exists(select 1 from public.customer_design_review_jobs where conversation_id=thread and state in ('queued','dispatching','delivery','waiting','attention') and resolved_at is null)
 then raise exception 'active session changed';end if;
 q:=public.icetak_agent_quote(cart);
 if q is distinct from offer->'quote' or q->>'safe' is distinct from 'true' then raise exception 'requote';end if;
 if jsonb_typeof(media) is distinct from 'array' then raise exception 'missing evidence';end if;
 for item in select value from jsonb_array_elements(cart->'items') loop
   if item->>'k' in ('edible','wafer','printed') and not exists(select 1 from jsonb_array_elements(media) t where t->>'message_id'=item->>'media') then raise exception 'missing design';end if;
 end loop;
 auto_ok:=case when pickup then opts->>'autoCash'='true' and profile->>'policy'='trusted' and profile->>'candidate'='true'
   and (q->>'total')::numeric<=coalesce((opts->>'cashLimit')::numeric,0)
   else opts->>'autoPay'='true' and exists(select 1 from public.private_runtime_settings where setting_key='draft_customer_web_enabled' and setting_value='true') end;
 if exists(select 1 from jsonb_array_elements(q->'items') t where t->>'k'='acrylic' and not exists(
   select 1 from public.products p where p.slug='acrylic-cake-topper' and p.is_published and p.status='active')) then auto_ok:=false;end if;
 work:=jsonb_build_object('customer',jsonb_build_object('name',name,'phone',v_phone),'delivery',q->>'delivery','delivery_fee',q->'delivery_fee',
   'items',q->'items','date_need',q->>'date_need','notify_whatsapp',false,'smart_scheduling_mode',case when pickup then 'manual' else 'auto' end,
   'whatsapp_identity',jsonb_build_object('phone',v_phone,'customer_master_id',mid),
   'evidence',jsonb_build_object('conversation_id',thread,'provider_message_id',p_event->>'provider_key','trigger_message_id',msg,
    'agent_offer',ref,'reference_media',media,'item_media',cart->'items','worker_version','agent-checkout-v1'),
   'admin_remark','WhatsApp • Semakan pelanggan '||ref::text);
 created:=public.icetak_create_generic_order_draft(case when pickup then 'pickup_trigger' else 'chat_trigger' end,thread,v_phone,name,work,request_key,
   (p_event->>'at')::timestamptz,msg,case when pickup then 'cash_counter' else 'prepaid' end,actor);
 if created->>'duplicate' is distinct from 'false' then raise exception 'duplicate';end if;
 select * into strict d from public.qrpay_order_drafts where id=(created->>'id')::uuid for update;
 if d.customer_phone is distinct from v_phone or d.draft_total is distinct from (q->>'total')::numeric or
    d.status<>'pending_admin' or jsonb_array_length(d.working_draft->'items')<>jsonb_array_length(q->'items') then raise exception 'draft changed';end if;
 insert into agent_orders.audit(master_id,actor,action,details) values(mid,actor,'customer_confirmed',jsonb_build_object(
   'offer',ref,'draft',d.id,'message',msg,'revision',profile->'revision','policy',profile->>'policy','cap',opts->'cashLimit'));
 if auto_ok is not true then return jsonb_build_object('state','staff','draft_id',d.id);end if;
 -- Approval and official conversion run in this transaction. Override heuristic
 -- extraction with the exact, re-priced lines the customer saw. Do not copy old addresses.
 snap:=work||jsonb_build_object('order_session_id',d.order_session_id,'source_type',d.source_type,'payment_mode',d.payment_mode);
 perform public.icetak_admin_approve_draft_for_customer(d.review_token,snap,actor);
 select * into strict d from public.qrpay_order_drafts where id=d.id;
 if d.draft_total is distinct from (q->>'total')::numeric or d.status<>'ready_customer' then raise exception 'quote changed';end if;
 for item in select value from jsonb_array_elements(q->'items') loop
   x:=d.working_draft->'items'->j;j:=j+1;
   if (x->>'price')::numeric is distinct from (item->>'price')::numeric or (x->>'qty')::int is distinct from (item->>'qty')::int or
      x->>'k' is distinct from item->>'k' or x->>'style' is distinct from item->>'style' or x->>'size' is distinct from item->>'size' or
      x->>'wording' is distinct from item->>'wording' or x->>'review' is distinct from item->>'review' then raise exception 'variation changed';end if;
 end loop;
 if not pickup then
   if d.payment_required is not true or d.payment_status<>'unpaid' or d.order_id is not null or d.customer_review_token is null then raise exception 'invalid prepaid';end if;
   return jsonb_build_object('state','prepaid','draft_id',d.id,'token',d.customer_review_token);
 end if;
 perform public.icetak_customer_confirm_draft(d.customer_review_token,'{}','customer:wa-button');
 select order_no into order_ref from public.qrpay_order_drafts where id=d.id and order_id is not null and status='confirmed';
 if order_ref is null then raise exception 'missing order';end if;
 return jsonb_build_object('state','pickup','draft_id',d.id,'order_no',order_ref);
end $$;
revoke all on function public.icetak_agent_accept(jsonb) from public,anon,authenticated;
grant execute on function public.icetak_agent_accept(jsonb) to service_role;
