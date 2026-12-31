import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@supabase/supabase-js'
import { Overview, Journal, Calendar, Money } from './Views'

const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)
const money = n => (n < 0 ? '-$' : '$') + Math.abs(Number(n || 0)).toFixed(2)
const sum = (a, k) => a.reduce((s, x) => s + Number(x[k] || 0), 0)
const tabs = ['Overview', 'Journal', 'Calendar', 'Accounts', 'Journeys', 'Finance', 'Alerts']
const tables = ['trading_accounts', 'journeys', 'trades', 'expenses', 'payouts', 'trade_events', 'cash_transactions', 'trade_notes']

async function all(t) {
  let out = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await db.from(t).select('*').order('id').range(i, i + 999)
    if (error) throw error
    out = out.concat(data)
    if (data.length < 1000) return out
  }
}

function Form({ fields, label, onSave }) {
  const [msg, setMsg] = useState('')
  async function submit(e) {
    e.preventDefault()
    const form = e.target
    const error = await onSave(Object.fromEntries(new FormData(form)))
    setMsg(error ? error.message : 'Saved'); if (!error) form.reset()
  }
  return <form className="panel form" onSubmit={submit}>
    {fields.map(([name, text, type = 'text', options]) => <label key={name}>{text}
      {options ? <select name={name}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
        : <input name={name} type={type} step="any" required />}</label>)}
    <button>{label}</button><p role="status">{msg}</p></form>
}

const Table = ({ head, rows, empty }) => rows.length ? <div className="panel scroll"><table>
  <thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead>
  <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div> : <p className="panel">{empty}</p>

const Stat = ({ label, value, n }) => <div className="stat"><b className={n < 0 ? 'loss' : ''}>{value}</b><span>{label}</span></div>

function Auth() {
  const [msg, setMsg] = useState('')
  const creds = e => Object.fromEntries(new FormData(e.target.closest('form')))
  const done = ({ error }, ok = '') => setMsg(error ? error.message : ok)
  return <main className="hero auth"><h1>LEDGER</h1><p>Know what your trading really pays you.</p>
    <form className="panel form" onSubmit={async e => { e.preventDefault(); done(await db.auth.signInWithPassword(creds(e))) }}>
      <label>Email<input name="email" type="email" required /></label>
      <label>Password<input name="password" type="password" minLength="6" required /></label>
      <button>Log in</button>
      <button type="button" className="ghost" onClick={async e => done(await db.auth.signUp(creds(e)), 'Check your email to confirm')}>Create account</button>
      <button type="button" className="ghost" onClick={async e => done(await db.auth.resetPasswordForEmail(creds(e).email, { redirectTo: location.origin }), 'Reset link sent')}>Reset password</button>
      <p role="status">{msg}</p></form></main>
}

export default function App() {
  const [session, setSession] = useState(null)
  const [tab, setTab] = useState('Overview')
  const [d, setD] = useState(Object.fromEntries(tables.map(t => [t, []])))
  const [err, setErr] = useState('')
  const [pick, setPick] = useState('')
  const [recovering, setRecovering] = useState(false)
  const load = useCallback(() => Promise.all(tables.map(all))
    .then(r => { setD(Object.fromEntries(tables.map((t, i) => [t, r[i]]))); setErr('') })
    .catch(e => setErr(navigator.onLine ? e.message : 'You are offline. Figures may be out of date.')), [])
  useEffect(() => {
    db.auth.getSession().then(r => setSession(r.data.session))
    const { data } = db.auth.onAuthStateChange((ev, s) => { setSession(s); if (ev === 'PASSWORD_RECOVERY') setRecovering(true) })
    return () => data.subscription.unsubscribe()
  }, [])
  const uid = session?.user.id
  useEffect(() => {
    if (!uid) return
    load()
    const timer = setInterval(load, 30000)
    const ch = db.channel('events').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'trade_events' }, async ({ new: e }) => {
      load()
      if (window.Notification?.permission === 'granted') (await navigator.serviceWorker.ready).showNotification(`LEDGER: ${e.type}`, { body: `${e.symbol} ${money(e.pnl)}`, icon: '/192.png' })
    }).subscribe()
    return () => { clearInterval(timer); db.removeChannel(ch) }
  }, [uid, load])

  if (!session) return <Auth />
  if (recovering) return <main className="hero auth"><Form label="Set new password" fields={[['password', 'New password', 'password']]}
    onSave={async v => { const { error } = await db.auth.updateUser(v); if (!error) setRecovering(false); return error }} /></main>

  const { trading_accounts: acc, journeys, trades, expenses, payouts, trade_events: events, cash_transactions: cash, trade_notes: notes } = d
  const accOf = id => acc.find(a => a.id === id) || {}
  const isFunded = t => accOf(t.account_id).stage === 'funded'
  const funded = sum(trades.filter(isFunded), 'net'), sim = sum(trades.filter(t => accOf(t.account_id).stage?.startsWith('phase')), 'net')
  const personal = sum(trades.filter(t => accOf(t.account_id).stage === 'personal'), 'net')
  const spent = sum(expenses, 'amount'), paid = sum(payouts.filter(p => p.status === 'received'), 'amount')
  const wins = trades.filter(t => t.net > 0), losses = trades.filter(t => t.net < 0)
  const sorted = [...trades].sort((a, b) => a.closed.localeCompare(b.closed))
  let run = 0
  const curve = sorted.map(t => ({ date: t.closed.slice(5, 10), pnl: +(run += Number(t.net)).toFixed(2) }))
  const jOpts = [['', 'None'], ...journeys.map(j => [j.id, j.name])]
  const add = table => async v => { const { error } = await db.from(table).insert({ ...v, journey_id: v.journey_id || null }); if (!error) load(); return error }
  const csv = () => {
    const keys = ['closed', 'symbol', 'side', 'volume', 'entry', 'exit', 'commission', 'swap', 'net']
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([[keys, ...sorted.map(t => keys.map(k => t[k]))].join('\n')], { type: 'text/csv' }))
    a.download = 'trades.csv'; a.click()
  }

  const shownAcc = pick ? acc.filter(a => String(a.id) === pick) : acc
  const shown = trades.filter(t => shownAcc.some(a => a.id === t.account_id))

  return <>
    <nav>{tabs.map(t => <button key={t} aria-current={t === tab} onClick={() => setTab(t)}>{t}</button>)}
      <button onClick={() => db.auth.signOut()}>Log out</button></nav>
    <header className="hero"><h1>{tab === 'Overview' ? money(paid - spent) : tab}</h1>
      {tab === 'Overview' && <p>Net cash profit: received payouts minus expenses</p>}</header>
    <main>
      {err && <p className="panel loss" role="alert">{err}</p>}
      {(tab === 'Overview' || tab === 'Journal' || tab === 'Calendar') && <select aria-label="Account" value={pick} onChange={e => setPick(e.target.value)}>
        <option value="">All accounts</option>{acc.map(a => <option key={a.id} value={a.id}>{a.name} ({a.stage})</option>)}</select>}
      {tab === 'Overview' && <Overview trades={shown} accounts={shownAcc} cash={cash} notes={notes} />}
      {tab === 'Journal' && <><button className="ghost" onClick={csv}>Export all as CSV</button><Journal trades={shown} accounts={shownAcc} notes={notes}
        onNote={async v => { const { error } = await db.from('trade_notes').upsert(v, { onConflict: 'trade_id' }); if (!error) load(); return error }}
        onLog={async v => { const { error } = await db.from('trades').insert({ ...v, user_id: uid }); if (!error) load(); return error }}
        onDelete={async id => { const { error } = await db.from('trades').delete().eq('id', id); if (error) setErr(error.message); else load() }} /></>}
      {tab === 'Calendar' && <Calendar trades={shown} />}
      {tab === 'Accounts' && <>
        <Form label="Connect account" fields={[['name', 'Account name'], ['journey_id', 'Challenge journey', '', jOpts],
          ['stage', 'Stage', '', [['phase1', 'Phase 1'], ['phase2', 'Phase 2'], ['funded', 'Funded'], ['personal', 'Personal']]],
          ['login', 'MT5 login', 'number'], ['password', 'Investor password (never your master one)', 'password'], ['server', 'Server']]}
          onSave={async body => { const { error } = await db.functions.invoke('connect-account', { body }); if (!error) load(); return error }} />
        <Table empty="No accounts yet. Connect one above." head={['Account', 'Stage', 'Balance', 'Equity', 'Status', 'Last sync']}
          rows={acc.map(a => [a.name, a.stage, money(a.balance), money(a.equity), a.error || a.status, a.last_sync ? new Date(a.last_sync).toLocaleString() : 'Never'])} /></>}
      {tab === 'Journeys' && <>
        <Form label="Add journey" fields={[['name', 'Challenge name'], ['firm', 'Prop firm'], ['size', 'Account size', 'number'], ['price', 'Price', 'number'], ['split', 'Profit split %', 'number']]}
          onSave={async v => { const { error } = await db.from('journeys').insert(v); if (!error) load(); return error }} />
        {journeys.map(j => <section className="panel" key={j.id}><h2>{j.name}, {j.firm}</h2>
          <label>Status<select value={j.status} onChange={async e => { await db.from('journeys').update({ status: e.target.value }).eq('id', j.id); load() }}>
            {['phase1', 'phase2', 'funded', 'failed', 'breached', 'archived'].map(s => <option key={s}>{s}</option>)}</select></label>
          <p>{acc.filter(a => a.journey_id === j.id).map(a => `${a.stage}: ${a.name} (${a.login})`).join(', ') || 'Link accounts from the Accounts tab.'}</p></section>)}
        <p>The price is for reference. Record the purchase under Finance so it counts.</p></>}
      {tab === 'Finance' && <>
        <Money expenses={expenses} payouts={payouts} />
        <Form label="Add expense" onSave={add('expenses')} fields={[['category', 'Category', '', ['Challenge', 'Reset', 'VPS', 'Tools', 'Other'].map(x => [x, x])], ['amount', 'Amount (USD)', 'number'], ['date', 'Date', 'date'], ['journey_id', 'Journey', '', jOpts]]} />
        <Form label="Add payout" onSave={add('payouts')} fields={[['amount', 'Your share (USD)', 'number'], ['status', 'Status', '', ['pending', 'confirmed', 'received'].map(x => [x, x])], ['date', 'Date', 'date'], ['journey_id', 'Journey', '', jOpts]]} />
        <Table empty="Nothing recorded yet." head={['Date', 'Type', 'Amount', 'Status']}
          rows={[...expenses.map(x => [x.date, x.category, money(-x.amount), 'paid out']), ...payouts.map(p => [p.date, 'Payout', money(p.amount),
            p.status === 'received' ? p.status : <button onClick={async () => { await db.from('payouts').update({ status: 'received' }).eq('id', p.id); load() }}>{p.status}: mark received</button>])]} /></>}
      {tab === 'Alerts' && <><button onClick={() => window.Notification ? Notification.requestPermission() : setErr('This browser does not support notifications')}>Turn on browser alerts</button>
        <p>Alerts arrive while LEDGER is open. The worker checks MT5 on a schedule, so expect a delay.</p>
        <Table empty="No trade alerts yet." head={['Time', 'Account', 'Event', 'Symbol', 'Net', 'Detected after']}
          rows={[...events].reverse().map(e => [new Date(e.at).toLocaleString(), accOf(e.account_id).name, e.type, e.symbol, money(e.pnl), Math.round((new Date(e.detected) - new Date(e.at)) / 1000) + 's'])} /></>}
    </main></>
}
