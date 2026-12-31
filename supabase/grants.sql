grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on journeys, expenses, payouts to authenticated;
grant select on trading_accounts, trades, trade_events, cash_transactions to authenticated;
grant select, insert, update, delete on journeys, trading_accounts, mt5_connections, trades, trade_events, cash_transactions, expenses, payouts to service_role;
