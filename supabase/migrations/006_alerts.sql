begin;
create table public.pendant_alerts (
  id uuid primary key default gen_random_uuid(),
  member uuid not null references auth.users(id) on delete cascade,
  link_hash bytea not null,
  photo_id uuid references public.pendant_photos(id) on delete cascade,
  message text not null check(length(message) between 1 and 220),
  created_at timestamptz not null default now(),
  unique(member,photo_id)
);
create index pendant_alert_order on public.pendant_alerts(member,created_at);
alter table public.pendant_alerts enable row level security;
revoke all on public.pendant_alerts from public,anon,authenticated;

create function public.pendant_alert(op text,link_key text default null,item uuid default null,body text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid; digest bytea; alert_id uuid;
begin
  if op in ('enqueue','test') then
    owner_id:=auth.uid();
    if owner_id is null then raise exception 'Sign in first'; end if;
    select key_hash into digest from public.pendant_links where member=owner_id for update;
    if digest is null then return '{"queued":false}'::jsonb; end if;
  elsif op in ('next','ack') and link_key ~ '^[a-f0-9]{64}$' then
    digest:=sha256(convert_to(link_key,'UTF8'));
    select member into owner_id from public.pendant_links where key_hash=digest for share;
    if owner_id is null then raise exception 'Invalid link'; end if;
  else raise exception 'Invalid notification request';
  end if;
  delete from public.pendant_alerts where member=owner_id
    and (created_at<now()-interval '30 minutes' or link_hash<>digest);
  if op='ack' then
    delete from public.pendant_alerts where member=owner_id and link_hash=digest and id=item;
    return '{"ok":true}'::jsonb;
  elsif op='next' then
    return coalesce((select jsonb_build_object('id',id,'message',message)
      from public.pendant_alerts where member=owner_id and link_hash=digest order by created_at,id limit 1),'{}'::jsonb);
  elsif op='test' then
    item:=null;
    body:='Insight Genius is connected. Your pendant speaker is working.';
    delete from public.pendant_alerts where member=owner_id and photo_id is null;
  elsif not exists(select 1 from public.pendant_photos where member=owner_id and id=item) then
    raise exception 'Unknown photo';
  end if;
  insert into public.pendant_alerts(member,link_hash,photo_id,message) values(owner_id,digest,item,btrim(body))
    on conflict(member,photo_id) do update set id=gen_random_uuid(),message=excluded.message,
      link_hash=excluded.link_hash,created_at=now() returning id into alert_id;
  return jsonb_build_object('queued',true,'id',alert_id);
end $$;
revoke all on function public.pendant_alert(text,text,uuid,text) from public;
grant execute on function public.pendant_alert(text,text,uuid,text) to anon,authenticated;
commit;
