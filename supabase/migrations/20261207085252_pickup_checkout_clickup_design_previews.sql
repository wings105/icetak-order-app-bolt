create or replace function public.icetak_customer_pickup_overview(p_token text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_master uuid;
  v_overview jsonb;
  v_orders jsonb;
begin
  v_master := public.icetak_pickup_master_from_token(p_token);
  if v_master is null then raise exception 'invalid_or_expired_pickup_link'; end if;
  v_overview := public.icetak_pickup_overview_for_master(v_master);

  select coalesce(jsonb_agg(
    jsonb_set(pickup_order.data, '{items}', (
      select coalesce(jsonb_agg(
        case
          when item.data->>'previewUrl' ~* '^https://([a-z0-9.-]+[.]clickup-attachments[.]com|attachments[.]clickup[.]com)/'
            and pickup_order.data->>'orderToken' ~ '^[a-zA-Z0-9_-]+$'
          then jsonb_set(item.data, '{previewUrl}', to_jsonb(
            'https://buivecgahhmrhlmfujgt.supabase.co/functions/v1/api/orders/'
            || (pickup_order.data->>'orderToken') || '/items/' || (item.data->>'id') || '/design-image'
          ))
          else item.data
        end order by item.position
      ), '[]'::jsonb)
      from jsonb_array_elements(pickup_order.data->'items') with ordinality as item(data, position)
    )) order by pickup_order.position
  ), '[]'::jsonb) into v_orders
  from jsonb_array_elements(v_overview->'orders') with ordinality as pickup_order(data, position);

  return jsonb_set(v_overview, '{orders}', v_orders);
end;
$$;
