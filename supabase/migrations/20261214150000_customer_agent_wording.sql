-- One append-only revision per standard prompt and channel. No customer transcript.
create table public.agent_reply_wording (
 channel text not null check (channel in ('whatsapp','shopee')),
 original text not null check (length(trim(original)) between 1 and 600),
 version int not null check (version>0),
 answer text not null check (length(trim(answer)) between 1 and 600),
 actor text not null,
 changed_at timestamptz not null default now(),
 primary key(channel,original,version)
);
alter table public.agent_reply_wording enable row level security;
revoke all on public.agent_reply_wording from public,anon,authenticated,service_role;
grant select,insert on public.agent_reply_wording to service_role;

-- Include recently replaced wording only as a way to recognise our own previous
-- follow-up prompts. A live conversation's context is limited to 24 hours.
create function public.icetak_agent_wording(p_channel text)
returns jsonb language sql stable security invoker set search_path='' as $$
 with ranked as (
   select original,answer,version,
    lag(changed_at) over (partition by original order by version desc) replaced_at
   from public.agent_reply_wording where channel=p_channel
 )
 select coalesce(jsonb_agg(jsonb_build_object('original',original,'answer',answer,
   'version',version,'current',replaced_at is null)),'[]'::jsonb)
 from ranked where replaced_at is null or replaced_at>=now()-interval '24 hours'
$$;

create function public.icetak_agent_wording_save(p_actor text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 ch text:=p_data->>'channel'; base text:=p_data->>'original'; msg text:=trim(p_data->>'answer');
 expected int:=(p_data->>'version')::int; ver int; faq public.reply_knowledge; saved jsonb;
begin
 if nullif(trim(p_actor),'') is null or nullif(msg,'') is null or length(msg)>600
    or expected is null or expected<0 or ch is null or ch not in ('whatsapp','shopee')
    or nullif(trim(base),'') is null then raise exception 'invalid wording';end if;
 if p_data->>'kind'='faq' then
   select * into faq from public.reply_knowledge where id=(p_data->>'id')::uuid for update;
   if not found or faq.published_version is distinct from expected or faq.published->>'answer' is distinct from base
     or not coalesce((faq.published->'channels') ? ch,false) then return '{"error":"STALE"}';end if;
   if faq.version<>faq.published_version or faq.draft is distinct from faq.published then return '{"error":"DRAFT"}';end if;
   saved:=public.reply_knowledge_save('save',p_actor,jsonb_build_object('id',faq.id,'version',expected,
     'draft',jsonb_set(faq.published,'{answer}',to_jsonb(msg))));
   saved:=public.reply_knowledge_save('publish',p_actor,jsonb_build_object('id',faq.id,'version',saved->'version'));
   return jsonb_build_object('version',saved->'published_version');
 end if;
 if p_data->>'kind' is distinct from 'prompt' then raise exception 'invalid type';end if;
 -- Serialize first insert and edits, including collisions with recently sent prompts.
 perform pg_advisory_xact_lock(hashtextextended('agent-wording:'||ch,0));
 select coalesce(max(version),0) into ver from public.agent_reply_wording where channel=ch and original=base;
 if ver<>expected then return '{"error":"STALE"}';end if;
 if exists(select 1 from jsonb_array_elements(public.icetak_agent_wording(ch)) r
    where r->>'original'<>base and (r->>'answer'=msg or r->>'original'=msg or r->>'answer'=base))
 then return '{"error":"DUPLICATE"}';end if;
 insert into public.agent_reply_wording(channel,original,version,answer,actor) values(ch,base,ver+1,msg,p_actor);
 return jsonb_build_object('version',ver+1);
end $$;
revoke all on function public.icetak_agent_wording(text),public.icetak_agent_wording_save(text,jsonb) from public,anon,authenticated;
grant execute on function public.icetak_agent_wording(text),public.icetak_agent_wording_save(text,jsonb) to service_role;
