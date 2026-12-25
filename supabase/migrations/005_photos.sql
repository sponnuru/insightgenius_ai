begin;
create table public.pendant_photos (
  id uuid primary key default gen_random_uuid(),
  member uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  jpeg text not null check (length(jpeg) <= 87384)
);
create index pendant_photos_owner on public.pendant_photos(member,created_at desc);
alter table public.pendant_photos enable row level security;
revoke all on public.pendant_photos from public,anon,authenticated;
grant select,delete on public.pendant_photos to authenticated;
create policy own_photos on public.pendant_photos for select to authenticated using (member = (select auth.uid()));
create policy remove_own_photos on public.pendant_photos for delete to authenticated using (member = (select auth.uid()));

create function public.save_pendant_photo(link_key text, photo text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid;
  bytes bytea;
begin
  if link_key is null or link_key !~ '^[0-9a-f]{64}$' then return 'unauthorized'; end if;
  select member into owner_id from public.pendant_links
    where key_hash = sha256(convert_to(link_key,'UTF8')) for update;
  if owner_id is null then return 'unauthorized'; end if;
  if photo is null or length(photo) > 87384 or photo !~ '^[A-Za-z0-9+/]+={0,2}$' then return 'invalid'; end if;
  bytes := decode(photo,'base64');
  if length(bytes) not between 128 and 65536 or substring(bytes from 1 for 3) <> decode('ffd8ff','hex')
    or substring(bytes from length(bytes)-1) <> decode('ffd9','hex') then return 'invalid'; end if;
  if (select count(*) from public.pendant_photos where member=owner_id) >= 100 then return 'full'; end if;
  insert into public.pendant_photos(member,jpeg) values(owner_id,photo);
  return 'saved';
end $$;
revoke all on function public.save_pendant_photo(text,text) from public,authenticated;
grant execute on function public.save_pendant_photo(text,text) to anon;
commit;
