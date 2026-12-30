-- lets you add and delete hand-logged trades; synced trades stay read-only
grant insert, delete on trades to authenticated;
create policy log_own on trades for insert with check (user_id = auth.uid() and position_id is null
  and exists (select 1 from trading_accounts a where a.id = account_id and a.user_id = auth.uid()));
create policy delete_manual on trades for delete using (user_id = auth.uid() and position_id is null);
