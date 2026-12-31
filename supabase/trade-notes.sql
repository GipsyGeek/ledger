create table trade_notes(id bigint generated always as identity primary key,
 user_id uuid not null default auth.uid(), trade_id bigint not null unique references trades on delete cascade,
 reason text, setup text, mood text, mistakes text[] default '{}', lesson text);
alter table trade_notes enable row level security;
create policy own on trade_notes for all using (user_id = auth.uid())
 with check (user_id = auth.uid() and exists (select 1 from trades t where t.id = trade_id and t.user_id = auth.uid()));
grant select, insert, update on trade_notes to authenticated;
