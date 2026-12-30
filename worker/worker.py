import os, time, base64
from datetime import datetime, timedelta, timezone
import MetaTrader5 as mt5
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from supabase import create_client

db = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
box = AESGCM(base64.b64decode(os.environ["MT5_KEY"]))
iso = lambda t: datetime.fromtimestamp(t, timezone.utc).isoformat()
now = lambda: datetime.now(timezone.utc).isoformat()

def save(table, rows, key):
    if rows: db.table(table).upsert(rows, on_conflict=key, ignore_duplicates=table != "trades").execute()

def sync(a):
    secret = db.table("mt5_connections").select("secret").eq("account_id", a["id"]).single().execute().data["secret"]
    iv, enc = map(base64.b64decode, secret.split("."))
    if not mt5.initialize(login=a["login"], password=box.decrypt(iv, enc, None).decode(), server=a["server"]):
        raise RuntimeError(f"MT5 login failed: {mt5.last_error()}")
    info = mt5.account_info()
    deals = mt5.history_deals_get(datetime(2000, 1, 1), datetime.now() + timedelta(days=2))
    if info is None or deals is None: raise RuntimeError(str(mt5.last_error()))
    own = {"user_id": a["user_id"], "account_id": a["id"]}
    positions, cash, trades, events = {}, [], [], []
    for d in deals:
        if d.type in (mt5.DEAL_TYPE_BUY, mt5.DEAL_TYPE_SELL): positions.setdefault(d.position_id, []).append(d)
        else: cash.append({**own, "deal_id": d.ticket, "amount": d.profit, "at": iso(d.time), "note": d.comment})
    for pid, ds in positions.items():
        ins = [d for d in ds if d.entry == mt5.DEAL_ENTRY_IN]
        outs = [d for d in ds if d.entry != mt5.DEAL_ENTRY_IN]
        vin, vout = sum(d.volume for d in ins), sum(d.volume for d in outs)
        if not ins or vout < vin - 1e-8: continue  # still open
        last = outs[-1]
        net = sum(d.profit + d.commission + d.swap + d.fee for d in ds)
        trades.append({**own, "position_id": pid, "symbol": ins[0].symbol,
            "side": "buy" if ins[0].type == mt5.DEAL_TYPE_BUY else "sell", "volume": vin,
            "entry": sum(d.price * d.volume for d in ins) / vin, "exit": sum(d.price * d.volume for d in outs) / vout,
            "opened": iso(ins[0].time), "closed": iso(last.time), "commission": sum(d.commission + d.fee for d in ds),
            "swap": sum(d.swap for d in ds), "net": round(net, 2)})
        if a["last_sync"]:
            kind = {mt5.DEAL_REASON_TP: "TP HIT", mt5.DEAL_REASON_SL: "SL HIT"}.get(last.reason, "Trade closed")
            if time.time() - last.time < 86400:
                events.append({**own, "deal_id": last.ticket, "type": kind, "symbol": last.symbol, "pnl": round(net, 2), "at": iso(last.time)})
    save("trades", trades, "account_id,position_id")
    save("cash_transactions", cash, "account_id,deal_id")
    save("trade_events", events, "account_id,deal_id")
    return {"balance": info.balance, "equity": info.equity, "status": "connected", "error": None, "last_sync": now()}

while True:
    for a in db.table("trading_accounts").select("*").execute().data:
        try: update = sync(a)
        except Exception as e: update = {"status": "error", "error": str(e)[:200]}
        finally: mt5.shutdown()
        db.table("trading_accounts").update(update).eq("id", a["id"]).execute()
    time.sleep(int(os.getenv("POLL_SECONDS", "60")))
