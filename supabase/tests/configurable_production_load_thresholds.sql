begin;

do $$ declare n int; expected text; q jsonb; snap jsonb; base jsonb; begin
 base:=public.icetak_smart_load_status()->'config';
 snap:=jsonb_build_object('source_latest_at',now(),'refreshed_at',now(),'complete',true);
 for n,expected in select * from (values(0,'normal'),(39,'normal'),(40,'busy'),(70,'busy'),(71,'peak')) v(n,e) loop
 update public.private_runtime_settings set setting_value=(snap||jsonb_build_object('workload',n))::text where setting_key='acrylic_scheduling_snapshot';
 q:=public.icetak_smart_load_status();if q->>'load' is distinct from expected or q->>'reason'<>'threshold' then raise exception 'boundary %: %',n,q;end if;
 end loop;
 update public.private_runtime_settings set setting_value=(snap||'{"workload":18,"complete":false}')::text where setting_key='acrylic_scheduling_snapshot';
 q:=public.icetak_smart_load_status();if q->>'load'<>'busy' or q->>'reason'<>'fallback' then raise exception 'fallback %',q;end if;
 update public.private_runtime_settings set setting_value=(base||'{"fallback_load":"peak"}')::text where setting_key='acrylic_scheduling_config';
 if public.icetak_smart_load_status()->>'load'<>'peak' then raise exception 'editable fallback';end if;
 update public.private_runtime_settings set setting_value=(base||'{"mode":"manual","manual_load":"normal"}')::text where setting_key='acrylic_scheduling_config';
 q:=public.icetak_smart_load_status();if q->>'load'<>'normal' or q->>'reason'<>'manual' then raise exception 'manual override';end if;
 update public.private_runtime_settings set setting_value=(base||'{"normal_below":20,"busy_max":25}')::text where setting_key='acrylic_scheduling_config';
 update public.private_runtime_settings set setting_value=(snap||'{"workload":26}')::text where setting_key='acrylic_scheduling_snapshot';
 if public.icetak_smart_load_status()->>'load'<>'peak' then raise exception 'editable limits';end if;
 update public.private_runtime_settings set setting_value=(snap||'{"workload":5,"source_latest_at":"2000-01-01T00:00:00Z"}')::text where setting_key='acrylic_scheduling_snapshot';
 if public.icetak_smart_load_status()->>'reason'<>'fallback' then raise exception 'old source';end if;
 if has_function_privilege('anon','public.icetak_admin_smart_scheduling(jsonb)','execute') or has_function_privilege('anon','public.icetak_smart_load_status()','execute') then raise exception 'unsafe ACL';end if;
 begin perform public.icetak_admin_smart_scheduling('{"mode":"manual"}');raise exception 'unauthenticated allowed';exception when others then if sqlerrm<>'Forbidden' then raise;end if;end;
end $$;
select 'PASS: 5 boundaries, configurable thresholds, manual override, configurable fallback, stale data and authorization' result;

rollback;
