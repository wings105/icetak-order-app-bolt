-- Cash due at collection is expected. Only an unpaid handover counts as arrears.
CREATE OR REPLACE FUNCTION public.icetak_agent_history(p_master uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
   and (pickup_collected_at is not null or stage='collected')) unsettled
 from done
)
select jsonb_build_object('id',cm.id,'policy',coalesce(p.policy,'normal'),'preferred',coalesce(p.preferred,'learn'),
 'revision',coalesce(p.revision,0),'counts',to_jsonb(stats),'candidate',(stats.pickups>=3 or p.policy is not distinct from 'trusted') and not stats.unsettled and not coalesce(cp.do_not_contact,false),
 'blocked',coalesce(cp.do_not_contact,false) or exists(select 1 from public.customer_identity_conflicts x
   where x.resolved_at is null and (x.existing_customer_master_id=cm.id or x.incoming_customer_master_id=cm.id)),
 'products',coalesce((select jsonb_agg(to_jsonb(v) order by n90 desc,n180 desc,k) from top_items v),'[]'),
 'variants',coalesce((select jsonb_agg(to_jsonb(v) order by n90 desc,n180 desc,k,size,style) from frequent v),'[]'),
 'last',coalesce((select jsonb_agg(to_jsonb(v)) from last_items v),'[]'))
from public.customer_master cm cross join stats left join agent_orders.preferences p on p.master_id=cm.id
left join public.customer_crm_profiles cp on cp.customer_master_id=cm.id
where cm.id=p_master and cm.status='active' and cm.merged_into_id is null
$function$;

CREATE OR REPLACE FUNCTION public.icetak_agent_preferences(p_updates jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r jsonb; m uuid; h jsonb; saved int:=0;
begin
 if jsonb_array_length(p_updates) not between 1 and 50 or nullif(trim(p_actor),'') is null then raise exception 'invalid updates';end if;
 for r in select value from jsonb_array_elements(p_updates) order by value->>'id' loop
   m:=(r->>'id')::uuid;
   perform 1 from public.customer_master where id=m for update;
   h:=public.icetak_agent_history(m);
   if h is null or (h->>'revision')::int is distinct from (r->>'revision')::int then raise exception 'stale profile';end if;
   if r->>'policy'='trusted' and ((h->>'blocked')::boolean or (h#>>'{counts,unsettled}')::boolean or (jsonb_array_length(p_updates)>1 and not (h->>'candidate')::boolean)) then raise exception 'not eligible';end if;
   insert into agent_orders.preferences(master_id,policy,preferred,revision,actor)
   values(m,r->>'policy',r->>'preferred',(r->>'revision')::int+1,p_actor)
   on conflict(master_id) do update set policy=excluded.policy,preferred=excluded.preferred,revision=excluded.revision,actor=excluded.actor,updated_at=now();
   insert into agent_orders.audit(master_id,actor,action,details) values(m,p_actor,'preference',
     jsonb_build_object('from',h->>'policy','old_preferred',h->>'preferred','to',r->>'policy','preferred',r->>'preferred','previous_revision',r->'revision'));
   saved:=saved+1;
 end loop;
 return jsonb_build_object('saved',saved);
end $function$;

CREATE OR REPLACE FUNCTION public.icetak_admin_crm_pickup_customers(p_search text DEFAULT ''::text, p_status text DEFAULT 'active'::text, p_stage text DEFAULT ''::text, p_tag text DEFAULT ''::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0, p_sort text DEFAULT 'recent'::text, p_pickup text DEFAULT 'all'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_limit int:=greatest(1,least(coalesce(p_limit,50),100));
  v_offset int:=greatest(0,coalesce(p_offset,0));
  v_q text:=lower(trim(coalesce(p_search,'')));
  v_digits text:=regexp_replace(lower(trim(coalesce(p_search,''))),'[^0-9]','','g');
  v_result jsonb;
begin
  if public.icetak_admin_crm_can_view() is not true then raise exception 'Forbidden' using errcode='42501'; end if;
  if p_pickup is null or p_pickup not in ('all','repeat','pickup','trusted','eligible','unsettled') then
    raise exception 'Invalid CRM pickup filter' using errcode='22023';
  end if;

  -- Narrow the history reads to plausible matches, including old unpaid
  -- pickups and explicit policies. Same authority as the WhatsApp profile.
  with scoped as materialized (
    select cm.*, coalesce(cp.stage,'customer') crm_stage, coalesce(cp.priority,'normal') crm_priority,
      cp.owner_username, coalesce(cp.do_not_contact,false) do_not_contact
    from public.customer_master cm
    left join public.customer_crm_profiles cp on cp.customer_master_id=cm.id
    where (coalesce(p_status,'active')='all' or cm.status=coalesce(nullif(p_status,''),'active'))
      and (coalesce(p_stage,'')='' or coalesce(cp.stage,'customer')=p_stage)
      and (coalesce(p_tag,'')='' or exists(
        select 1 from public.customer_crm_tag_links ctl join public.customer_crm_tags ct on ct.id=ctl.tag_id
        where ctl.customer_master_id=cm.id and lower(ct.name)=lower(p_tag)
      ))
      and (
        v_q=''
        or lower(coalesce(cm.admin_name_override,cm.display_name,'')) like '%'||v_q||'%'
        or (
          v_digits <> ''
          and lower(coalesce(cm.primary_phone_normalized,'')) like '%'||v_digits||'%'
        )
        or lower(coalesce(cm.email,'')) like '%'||v_q||'%'
        or exists(
          select 1
          from public.customer_identifiers_master ci
          where ci.customer_master_id=cm.id
            and lower(coalesce(ci.identifier_value,'')) like '%'||v_q||'%'
        )
      )
  ), history_orders as (
    -- Mirror icetak_agent_history for the display counters only. Avoid
    -- loading every customer's 180-day product breakdown on each keypress.
    select c.customer_master_id as id, o.created_at,
      lower(coalesce(nullif(o.delivery_method,''),o.delivery,''))='pickup' as pickup,
      o.pickup_collected_at, o.delivered_at, lower(coalesce(o.fulfillment_stage,'')) as stage,
      o.payment_status, lower(coalesce(o.status,'')) as status
    from public.orders o join public.customers c on c.id=o.customer_id
    where c.customer_master_id is not null and o.created_at<=now()
      and lower(concat_ws(' ',o.status,o.admin_status,o.fulfillment_stage,o.payment_status)) !~ 'cancel|batal|refund|void|reject'
  ), counters as (
    select id, count(*) filter(where done) as completed,
      count(*) filter(where done and pickup) as pickups,
      bool_or(pickup and payment_status is distinct from 'paid' and
        (pickup_collected_at is not null or stage='collected')) is true as unpaid
    from (
      select *, created_at>=now()-interval '90 days' and payment_status='paid'
        and case when pickup then pickup_collected_at is not null else
          delivered_at is not null or stage in ('delivered','completed') or status in ('completed','delivered') end as done
      from history_orders
    ) o group by id
  ), candidates as materialized (
    select s.id, coalesce(c.completed,0) as completed, coalesce(c.pickups,0) as pickups,
      coalesce(c.unpaid,false) as unpaid, coalesce(p.policy,'normal') as policy,
      -- Delegate approval eligibility, blocks and identity conflicts to
      -- the canonical profile, including trusted profiles due for review.
      case when c.pickups>=3 or p.policy='trusted' then public.icetak_agent_history(s.id) end as h
    from scoped s
    left join counters c on c.id=s.id
    left join agent_orders.preferences p on p.master_id=s.id
    where s.status='active' and s.merged_into_id is null
      and (c.completed>=2 or c.pickups>0 or c.unpaid or p.policy<>'normal')
  ), flags as (
    select id, completed, pickups, unpaid, policy,
      coalesce(h->>'candidate'='true' and h->>'blocked'='false',false) as qualifies
    from candidates
  ), filtered as materialized (
    select s.*, f.completed>=2 as is_repeat, f.pickups>0 as has_pickup,
      f.policy='trusted' as is_trusted, f.policy='normal' and f.qualifies as can_approve,
      f.unpaid as unsettled,
      case when f.id is not null then jsonb_build_object(
        'orders90',f.completed, 'pickups90',f.pickups, 'unsettled',f.unpaid,
        'policy',f.policy, 'qualifies',f.qualifies
      ) end as habits
    from scoped s left join flags f on f.id=s.id
  ), counts as (
    select jsonb_build_object(
      'all', count(*), 'repeat',count(*) filter(where is_repeat),
      'pickup',count(*) filter(where has_pickup), 'trusted',count(*) filter(where is_trusted),
      'eligible',count(*) filter(where can_approve), 'unsettled',count(*) filter(where unsettled)
    ) as totals from filtered
  ), matching as (
    select * from filtered where case p_pickup
      when 'all' then true when 'repeat' then is_repeat when 'pickup' then has_pickup
      when 'trusted' then is_trusted when 'eligible' then can_approve
      when 'unsettled' then unsettled else false end
  ), internal_orders as (
    select c.customer_master_id, count(*) order_count,
      sum(case when lower(coalesce(o.status,'')) not like '%cancel%' then coalesce(o.total,0) else 0 end) spend,
      max(o.created_at) last_order_at
    from public.customers c join public.orders o on o.customer_id=c.id
    where c.customer_master_id is not null
    group by c.customer_master_id
  ), market_orders as (
    select mc.customer_master_id, count(*) order_count,
      sum(case when lower(coalesce(m.current_status,'')) not like '%cancel%' then coalesce(mf.buyer_paid,mf.product_subtotal,0) else 0 end) spend,
      max(m.placed_at) last_order_at
    from public.marketplace_customers mc
    join public.marketplace_orders m on m.buyer_customer_id=mc.id and m.internal_order_id is null
    left join public.marketplace_order_financials mf on mf.order_id=m.id
    where mc.customer_master_id is not null
    group by mc.customer_master_id
  ), enriched as (
    select f.*,
      coalesce(io.order_count,0)+coalesce(mo.order_count,0) order_count,
      coalesce(io.spend,0)+coalesce(mo.spend,0) lifetime_spend,
      greatest(io.last_order_at,mo.last_order_at) last_order_at
    from matching f
    left join internal_orders io on io.customer_master_id=f.id
    left join market_orders mo on mo.customer_master_id=f.id
  ), paged as materialized (
    select * from enriched
    order by
      case when p_sort='spend' then lifetime_spend end desc nulls last,
      case when p_sort='orders' then order_count end desc nulls last,
      case when p_sort='name' then lower(coalesce(admin_name_override,display_name,'')) end asc nulls last,
      case when p_sort not in ('spend','orders','name') then coalesce(last_order_at,last_seen_at,updated_at,created_at) end desc nulls last,
      id
    limit v_limit offset v_offset
  ), detailed as (
    select f.*,
      coalesce(addr.address_count,0) address_count,
      coalesce(task.open_tasks,0) open_tasks,
      coalesce(tags.tags,'[]'::jsonb) tags,
      coalesce(ch.channels,'[]'::jsonb) channels
    from paged f
    left join lateral (select count(*) address_count from public.customer_addresses a where a.customer_master_id=f.id and a.archived_at is null) addr on true
    left join lateral (select count(*) open_tasks from public.customer_crm_tasks t where t.customer_master_id=f.id and t.status='open') task on true
    left join lateral (
      select coalesce(jsonb_agg(ct.name order by ct.name),'[]'::jsonb) tags
      from public.customer_crm_tag_links ctl join public.customer_crm_tags ct on ct.id=ctl.tag_id where ctl.customer_master_id=f.id
    ) tags on true
    left join lateral (
      select coalesce(jsonb_agg(distinct x.source_system) filter(where x.source_system is not null),'[]'::jsonb) channels
      from public.customer_source_records x where x.customer_master_id=f.id
    ) ch on true
  ), results as (
    select coalesce(jsonb_agg(jsonb_build_object(
    'id',id,
    'name',coalesce(nullif(admin_name_override,''),nullif(display_name,''),'Unnamed Customer'),
    'sourceName',coalesce(display_name,''),
    'phone',coalesce(primary_phone_normalized,''),
    'email',coalesce(email,''),
    'status',status,
    'stage',crm_stage,
    'priority',crm_priority,
    'owner',coalesce(owner_username,''),
    'doNotContact',do_not_contact,
    'orderCount',order_count,
    'lifetimeSpend',lifetime_spend,
    'lastOrderAt',last_order_at,
    'lastSeenAt',last_seen_at,
    'addressCount',address_count,
    'openTasks',open_tasks,
    'tags',tags,
    'channels',channels,
    'habits',habits
  ) order by
      case when p_sort='spend' then lifetime_spend end desc nulls last,
      case when p_sort='orders' then order_count end desc nulls last,
      case when p_sort='name' then lower(coalesce(admin_name_override,display_name,'')) end asc nulls last,
      case when p_sort not in ('spend','orders','name') then coalesce(last_order_at,last_seen_at,updated_at,created_at) end desc nulls last,
      id),'[]'::jsonb) as rows from detailed
  )
  select jsonb_build_object(
    'ok',true,'total',totals->p_pickup,'limit',v_limit,'offset',v_offset,'rows',results.rows,
    'pickupCounts',totals,
    'summary',jsonb_build_object(
      'active',(select count(*) from public.customer_master where status='active'),
      'merged',(select count(*) from public.customer_master where status='merged'),
      'withPhone',(select count(*) from public.customer_master where status='active' and nullif(primary_phone_normalized,'') is not null),
      'withEmail',(select count(*) from public.customer_master where status='active' and nullif(email,'') is not null),
      'openTasks',(select count(*) from public.customer_crm_tasks where status='open')
    )
  ) into v_result from counts cross join results;
  return v_result;
end
$function$;
