-- Unified Inbox. Receipt time is the clock for grouping, not the sender's
-- timestamp. The timestamp + id ordering remains the one used by reserve.
set local lock_timeout='3s';
alter table customer_agent.jobs
 add column batch_started_at timestamptz,
 add column batch_kind text check(batch_kind in ('button','question','greeting','order','media'));

-- Scheduling only. An interactive payload is never authority to place an
-- order. match_offer still checks the original offer, receipt and identities.
create function customer_agent.reply_kind(ch text, typ text, body text, payload jsonb)
returns text language plpgsql immutable security invoker set search_path='' as $$
declare
 raw_text text:=lower(left(coalesce(body,''),1200));
 q text:=trim(regexp_replace(raw_text,'[^[:alnum:]]+',' ','g'));
begin
 if ch='whatsapp' and
    payload#>>'{data,raw,message,interactive,button_reply,id}' ~ '^ico:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}:(ok|edit|staff)$'
    and nullif(trim(payload#>>'{data,raw,message,context,id}'),'') is not null
 then return 'button'; end if;
 if typ in ('image','image_with_text','photo','document','file','pdf') then return 'media'; end if;
 if q ~ '^(hi+|hai+|hye|hey|helo|hello|slm|salam|as salam|ass?alam|ass?alamualaikum|ass?alam u alaikum|good (morning|afternoon|evening)|selamat (pagi|petang|malam))( (kak|sis|admin|boss|tuan|puan|bro))*$'
 then return 'greeting'; end if;
 -- Product questions are common. Do not treat a size in a price enquiry
 -- as a new order. A fragment after an order keeps its longer waiting time.
 if position('?' in raw_text)>0 or q ~ '\m(berapa|brp|harga|price|how|what|which|when|where|bila|mana|cara|macam mana|mcm mana|camne|mcmne|contoh|sample|stok|stock|status|tracking|sempat|sesuai|beza|cadang|ada tak|boleh tak|boleh ke)\M'
 then return 'question'; end if;
 if q ~ '\m((nak|nk|mahu|mau|want|tolong) (buat |to )?(order|oder|tempah|beli|print|repeat|edible|wafer|acrylic|akrilik|topper|cake topper)|order|tempah|repeat|macam biasa|mcm biasa|edible|wafer|acrylic|akrilik|topper|artpaper|mirror gold|burn away|printed|glossy|nama|name|wording|tulis|bulat|round|love|heart|petak|square|segi empat|warna|gold|silver|hitam|putih|pink|keping|pcs?|unit|inci|inch(es)?|pickup|pick up|ambil sendiri|pos|postage|tarikh|guna|nak pakai|a[4-7]|[0-9]+(pcs?|cm|mm|inch(es)?|inci|keping|unit))\M'
    or q ~ '^[0-9]+( [0-9]+){0,2}$' then return 'order'; end if;
 return 'question';
end $$;
revoke all on function customer_agent.reply_kind(text,text,text,jsonb) from public,anon,authenticated;

create or replace function customer_agent.enqueue() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 cfg customer_agent.control; prior record; received timestamptz; started timestamptz;
 kind text; delay_s int; fresh uuid;
begin
 select * into cfg from customer_agent.control;
 if not cfg.enabled or (to_jsonb(cfg)->>new.channel) not in ('draft','auto') or new.created_at<cfg.changed_at
    or nullif(trim(new.provider_message_id),'') is null then return new; end if;

 -- Serialise arrivals in this thread only. Existing message sync also
 -- updates this conversation. Never hold a lock across an API call.
 perform 1 from public.conversations where id=new.conversation_id for no key update;
 if exists(select 1 from customer_agent.pauses where conversation_id=new.conversation_id)
   or exists(select 1 from public.messages where conversation_id=new.conversation_id
      and (created_at,id)>(new.created_at,new.id)) then return new;end if;

 received:=clock_timestamp();
 started:=received;
 kind:=customer_agent.reply_kind(new.channel,new.message_type,coalesce(nullif(new.text_content,''),new.caption),new.raw_payload);
 select j.id, j.batch_started_at, j.batch_kind, m.created_at as sent_at, m.id as mid into prior
 from customer_agent.jobs j join public.messages m on m.id=j.message_id
 where j.conversation_id=new.conversation_id and j.channel=new.channel and j.revision=cfg.revision
   and j.state in ('queued','working') and j.created_at>=received-interval '15 minutes'
 order by m.created_at desc,m.id desc limit 1 for update of j;

 if found and prior.batch_started_at is not null and kind<>'button' and prior.batch_kind<>'button'
    and not exists(select 1 from public.messages where conversation_id=new.conversation_id
      and direction='outbound' and (created_at,id)>(prior.sent_at,prior.mid)) then
   started:=prior.batch_started_at;
   if prior.batch_kind='media' then kind:='media';
   elsif prior.batch_kind='order' and kind<>'media' then kind:='order';end if;
 end if;
 delay_s:=case kind when 'button' then 0 when 'media' then 20 when 'question' then 8 else 15 end;
 insert into customer_agent.jobs(conversation_id,message_id,channel,provider_key,revision,batch_started_at,batch_kind,due)
 values(new.conversation_id,new.id,new.channel,new.provider_message_id,cfg.revision,started,kind,
    greatest(received,least(received+make_interval(secs=>delay_s),started+interval '45 seconds')))
 on conflict do nothing returning id into fresh;
 -- Do not retire an existing job when a duplicate webhook loses the insert.
 -- Never change a reserved send, creation, receipt or completed job.
 if fresh is not null then
   update customer_agent.jobs set state='skipped',reason='NEW_MESSAGE',updated_at=received
    where conversation_id=new.conversation_id and channel=new.channel and revision=cfg.revision
      and id<>fresh and state in ('queued','working');
 end if;
 return new;
exception when others then
 raise warning 'customer_agent enqueue failed %',sqlstate;
 return new;
end $$;
revoke all on function customer_agent.enqueue() from public,anon,authenticated;

-- Poll the existing local due index each second while processing is enabled.
-- No new cron job, no external request when idle. Restore the old cadence on Off.
create function customer_agent.sync_poll_interval() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 running boolean:=new.enabled and (new.whatsapp<>'off' or new.shopee<>'off');
 desired text:=case when running then '1 second' else '10 seconds' end;
 scheduler record;
begin
 select jobid,schedule into strict scheduler from cron.job where jobname='customer-agent-inbox'
   and username=current_user and database=current_database() and command='select customer_agent.tick()';
 if scheduler.schedule<>desired then
   perform cron.alter_job(scheduler.jobid,schedule=>desired);
 end if;
 return new;
exception when others then
 -- An unavailable scheduler must never prevent stopping the agent.
 if running then raise;end if;
 raise warning 'customer_agent idle cadence unchanged %',sqlstate;
 return new;
end $$;
revoke all on function customer_agent.sync_poll_interval() from public,anon,authenticated;
create trigger customer_agent_poll_interval after update of enabled,whatsapp,shopee on customer_agent.control
 for each row execute function customer_agent.sync_poll_interval();

-- Install against the current switches without saving or advancing settings.
do $install$
declare scheduler record; desired text;
begin
 select case when enabled and (whatsapp<>'off' or shopee<>'off') then '1 second' else '10 seconds' end
    into strict desired from customer_agent.control for update;
 select jobid,schedule into strict scheduler from cron.job where jobname='customer-agent-inbox'
    and username=current_user and database=current_database() and command='select customer_agent.tick()';
 if scheduler.schedule<>desired then perform cron.alter_job(scheduler.jobid,schedule=>desired);end if;
end $install$;
