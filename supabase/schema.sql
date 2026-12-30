create table journeys(id uuid primary key default gen_random_uuid(),user_id uuid not null default auth.uid() references auth.users,
 name text not null,firm text,size numeric,price numeric,split numeric default 80,
 status text default 'phase1' check(status in('phase1','phase2','funded','failed','breached','archived')),unique(id,user_id));
create table trading_accounts(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users,journey_id uuid,
 name text not null,stage text,login bigint,server text,balance numeric,equity numeric,status text default 'pending',error text,last_sync timestamptz,
 unique(id,user_id),foreign key(journey_id,user_id) references journeys(id,user_id));
-- no policies: only the server can read this
create table mt5_connections(account_id uuid primary key references trading_accounts on delete cascade,secret text not null);
create table trades(id bigint generated always as identity primary key,user_id uuid not null,account_id uuid not null references trading_accounts,
 position_id bigint,symbol text,side text,volume numeric,entry numeric,exit numeric,opened timestamptz,closed timestamptz,commission numeric,swap numeric,net numeric,unique(account_id,position_id));
create table trade_events(id bigint generated always as identity primary key,user_id uuid not null,account_id uuid not null references trading_accounts,
 deal_id bigint,type text,symbol text,pnl numeric,at timestamptz,detected timestamptz default now(),unique(account_id,deal_id));
create table cash_transactions(id bigint generated always as identity primary key,user_id uuid not null,account_id uuid not null references trading_accounts,
 deal_id bigint,amount numeric,at timestamptz,note text,unique(account_id,deal_id));
create table expenses(id bigint generated always as identity primary key,user_id uuid not null default auth.uid(),journey_id uuid,category text,amount numeric not null check(amount>0),date date default current_date,
 foreign key(journey_id,user_id) references journeys(id,user_id));
create table payouts(id bigint generated always as identity primary key,user_id uuid not null default auth.uid(),journey_id uuid,amount numeric not null check(amount>0),
 status text default 'pending' check(status in('estimated','pending','confirmed','received','rejected')),date date default current_date,
 foreign key(journey_id,user_id) references journeys(id,user_id));
do $$ declare t text; begin
 foreach t in array array['journeys','trading_accounts','mt5_connections','trades','trade_events','cash_transactions','expenses','payouts'] loop
  execute format('alter table %I enable row level security',t);
 end loop;
 foreach t in array array['journeys','expenses','payouts'] loop
  execute format('create policy own on %I for all using(user_id=auth.uid()) with check(user_id=auth.uid())',t);
 end loop;
 foreach t in array array['trading_accounts','trades','trade_events','cash_transactions'] loop
  execute format('create policy read_own on %I for select using(user_id=auth.uid())',t);
 end loop;
end $$;
alter publication supabase_realtime add table trade_events;

grant usage on schema public to authenticated, service_role;

-- logged-in users (your row security still limits them to their own rows)
grant select, insert, update, delete on journeys, expenses, payouts to authenticated;
grant select on trading_accounts, trades, trade_events, cash_transactions to authenticated;

-- the edge function and worker
grant select, insert, update, delete on
  journeys, trading_accounts, mt5_connections, trades, trade_events,
  cash_transactions, expenses, payouts
to service_role;
