-- After schema.sql (or 002) and 003. Run as the database owner.
-- Only this RPC accesses device links and history. No service-role key leaves Postgres.
begin;
create table if not exists public.pendant_links (
    member uuid primary key references auth.users(id) on delete cascade,
    key_hash bytea unique,
    focus uuid references public.goals(id) on delete set null
);
create table if not exists public.pendant_events (
    member uuid not null references auth.users(id) on delete cascade,
    event_id uuid not null,
    saved_at timestamptz not null default now(),
    body jsonb not null,
    primary key(member,event_id)
);
create index if not exists pendant_recent on public.pendant_events(member,saved_at desc);
alter table public.pendant_links enable row level security;
alter table public.pendant_events enable row level security;
revoke all on public.pendant_links, public.pendant_events from public, anon, authenticated;

create or replace function public.pendant_bridge(op text, payload jsonb default '{}'::jsonb, link_key text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    gid uuid;
    eid uuid;
    doc jsonb;
    change jsonb;
    kind text;
    content text;
    goal public.goals%rowtype;
    new_title text;
    new_parent uuid;
    generated text;
begin
    if owner_id is null then
        if link_key is null or link_key !~ '^[0-9a-f]{64}$' then
            raise exception 'Invalid pendant link';
        end if;
        select member into owner_id from public.pendant_links
          where key_hash = sha256(convert_to(link_key,'UTF8'));
        if owner_id is null then raise exception 'Revoked pendant link'; end if;
    end if;

    if op in ('issue','revoke') then
        if auth.uid() is null then raise exception 'Sign in to manage links'; end if;
        if op = 'issue' then
            generated := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
        end if;
        insert into public.pendant_links(member,key_hash)
            values(owner_id,sha256(convert_to(generated,'UTF8')))
            on conflict(member) do update set key_hash=excluded.key_hash;
        return jsonb_build_object('key',generated);
    end if;

    if op = 'claim_ai' then
        perform pg_advisory_xact_lock(hashtextextended(owner_id::text,0));
        if (select count(*) from public.ai_usage where user_id=owner_id
            and created_at > now()-interval '3 hours') >= 10 then
            return jsonb_build_object('ok',false);
        end if;
        insert into public.ai_usage(user_id,action) values(owner_id,'pendant');
        return jsonb_build_object('ok',true);
    elsif op = 'state' then
        return jsonb_build_object(
          'goals', coalesce((select jsonb_agg(jsonb_build_object('id',g.id, 'parent_id',g.parent_id,
                    'title',g.title,'progress',g.progress,'notes',g.notes) order by g.created_at, g.id)
                    from public.goals g where g.user_id=owner_id),'[]'::jsonb),
          'plan',(select settings->'plan' from public.profiles where user_id=owner_id),
          'focus_id',(select focus from public.pendant_links where member=owner_id),
          'linked',exists(select 1 from public.pendant_links where member=owner_id and key_hash is not null),
          'events',coalesce((select jsonb_agg(x.body order by x.pending desc,x.saved_at desc)
                   from (select body,saved_at,(body->>'status'='pending') pending
                         from public.pendant_events where member=owner_id
                         order by pending desc,saved_at desc limit 60) x),'[]'::jsonb));
    elsif op = 'focus' then
        gid := (payload->>'id')::uuid;
        if gid is not null and not exists(select 1 from public.goals where user_id=owner_id and id=gid) then
            raise exception 'Unknown goal';
        end if;
        insert into public.pendant_links(member,focus) values(owner_id,gid)
           on conflict(member) do update set focus=excluded.focus;
    elsif op = 'create' then
        new_title := btrim(payload->>'title');
        new_parent := (payload->>'parent_id')::uuid;
        if new_title is null then raise exception 'Missing title'; end if;
    elsif op = 'event' then
        gid := (payload->>'goal_id')::uuid;
        if gid is not null and not exists(select 1 from public.goals where id=gid and user_id=owner_id) then
            raise exception 'Goal no longer available';
        end if;
        if coalesce(payload->>'status','') not in ('pending','answered')
           or jsonb_typeof(payload->'transcript') is distinct from 'string'
           or jsonb_typeof(payload->'reply') is distinct from 'string'
           or octet_length(payload::text)>12000 then raise exception 'Invalid event'; end if;
        insert into public.pendant_events(member,event_id,body) values(owner_id,(payload->>'id')::uuid,payload);
    elsif op = 'delete' then
        delete from public.pendant_events where member=owner_id and event_id=(payload->>'id')::uuid;
    elsif op = 'review' then
        eid := (payload->>'id')::uuid;
        select body into doc from public.pendant_events where member=owner_id and event_id=eid for update;
        if doc is null or doc->>'status' is distinct from 'pending' then raise exception 'Already reviewed'; end if;
        if jsonb_typeof(payload->'approve') is distinct from 'boolean' then raise exception 'Missing decision'; end if;
        if payload->'approve'='true'::jsonb then
            change := doc->'change';
            kind := change->>'kind';
            content := btrim(change->>'value');
            if coalesce(content,'')='' then raise exception 'Missing proposal'; end if;
            if kind <> 'goal' then
                gid := (doc->>'goal_id')::uuid;
                select * into goal from public.goals where id=gid and user_id=owner_id for update;
                if not found or goal.title is distinct from (doc->>'goal_title') then
                    raise exception 'Goal changed. Dismiss and repeat.';
                end if;
            end if;
            if kind='progress' then
                if goal.progress is distinct from (change->>'before')::int then
                    raise exception 'Progress changed. Dismiss and repeat.';
                end if;
                update public.goals set progress=content::int where id=gid and user_id=owner_id;
            elsif kind='note' then
                if length(goal.notes)+length(content)+(case when goal.notes='' then 0 else 1 end) > 2000 then
                    raise exception 'Goal notes are full';
                end if;
                update public.goals set notes=concat_ws(E'\n',nullif(notes,''),content)
                    where id=gid and user_id=owner_id;
            elsif kind in ('step','goal') then
                new_title := content;
                if kind='step' then new_parent := gid; end if;
            else
                raise exception 'Unknown proposal';
            end if;
        end if;
        update public.pendant_events set body=doc || jsonb_build_object('status',
            case when payload->'approve'='true'::jsonb then 'approved' else 'dismissed' end)
          where member=owner_id and event_id=eid;
    else
        raise exception 'Unknown operation';
    end if;
    if new_title is not null then
        if new_parent is not null and not exists(select 1 from public.goals where id=new_parent and user_id=owner_id) then
            raise exception 'Parent unavailable';
        end if;
        insert into public.goals(user_id,parent_id,title,category)
          values(owner_id,new_parent,new_title,case when new_parent is null then 'long' else 'short' end)
          returning id into gid;
        insert into public.pendant_links(member,focus) values(owner_id,gid)
          on conflict(member) do update set focus=excluded.focus;
    end if;
    return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.pendant_bridge(text,jsonb,text) from public;
grant execute on function public.pendant_bridge(text,jsonb,text) to authenticated, anon;
commit;
