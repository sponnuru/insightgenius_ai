begin;
-- Only an empty wake-up signal leaves the queue. Never broadcast row data.
create or replace function public.pendant_wake() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform realtime.send('{}'::jsonb,'wake','pendant-' || encode(sha256(new.link_hash),'hex'),false);
  return new;
exception when others then
  -- Delivery remains available through the authenticated queue.
  return new;
end $$;
revoke all on function public.pendant_wake() from public, anon, authenticated;
drop trigger if exists pendant_wake on public.pendant_alerts;
create trigger pendant_wake after insert or update on public.pendant_alerts
for each row execute function public.pendant_wake();
commit;
