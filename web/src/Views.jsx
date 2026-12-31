import { useState } from 'react'
import { PieChart, Pie, Cell, AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'

const $ = n => (n < 0 ? '-$' : n > 0 ? '+$' : '$') + Math.abs(n).toFixed(2)
const cls = n => n < 0 ? 'loss' : n > 0 ? 'win' : ''
const total = a => a.reduce((s, t) => s + Number(t.net), 0)
const group = (a, f) => a.reduce((o, t) => ((o[f(t)] ||= []).push(t), o), {})
const day = t => t.closed.slice(0, 10)
// MT5 times are broker time stored as UTC, so show them as UTC
const fmt = (s, o) => new Date(s).toLocaleString([], { timeZone: 'UTC', ...o })
const since = (a, n) => n ? a.filter(t => Date.now() - new Date(t.closed) < n * 864e5) : a
const byTime = a => [...a].sort((x, y) => new Date(x.closed) - new Date(y.closed))
const held = t => { const m = Math.round((new Date(t.closed) - new Date(t.opened)) / 6e4); return `${Math.floor(m / 60)}h ${m % 60}m` }
const Card = ({ label, value, sub, n }) => <div className="card"><span>{label}</span><b className={n === undefined ? '' : cls(n)}>{value}</b><small>{sub}</small></div>
const Pick = ({ value, set, options }) => <select value={value} onChange={e => set(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>

const SETUPS = ['', 'Breakout', 'Pullback', 'Reversal', 'Trend', 'Range', 'News', 'No setup']
const MOODS = ['', 'Calm', 'Confident', 'Unsure', 'FOMO', 'Frustrated', 'Bored']
const MISTAKES = ['Entered early', 'Chased price', 'Moved stop', 'Closed early', 'Too big', 'Revenge trade', 'Broke my rules']

function Note({ trade, note = {}, onNote }) {
  const [msg, setMsg] = useState('')
  async function save(e) {
    e.preventDefault()
    const f = new FormData(e.target)
    const error = await onNote({ ...Object.fromEntries(f), mistakes: f.getAll('mistakes'), trade_id: trade.id })
    setMsg(error ? error.message : 'Saved')
  }
  const choose = (name, label, options) => <label>{label}<select name={name} defaultValue={note[name] || ''}>{options.map(o => <option key={o} value={o}>{o || 'Not set'}</option>)}</select></label>
  return <form className="note" onSubmit={save} onChange={() => setMsg('')}>
    <label>Why did you enter?<textarea name="reason" rows="3" defaultValue={note.reason} /></label>
    {choose('setup', 'Setup', SETUPS)}
    {choose('mood', 'How did you feel?', MOODS)}
    <fieldset><legend>Mistakes</legend>{MISTAKES.map(m => <label key={m}><input type="checkbox" name="mistakes" value={m} defaultChecked={note.mistakes?.includes(m)} />{m}</label>)}</fieldset>
    <label>What did you learn?<textarea name="lesson" rows="2" defaultValue={note.lesson} /></label>
    <button>Save note</button><p role="status">{msg}</p></form>
}

function Habits({ trades, notes }) {
  const pairs = trades.map(t => [t, notes.find(n => n.trade_id === t.id)]).filter(p => p[1])
  const rank = keys => Object.entries(pairs.reduce((o, [t, n]) => { keys(n).filter(Boolean).forEach(k => (o[k] ||= []).push(t)); return o }, {}))
    .map(([k, a]) => [k, total(a), a.length]).sort((a, b) => a[1] - b[1])
  return <section className="panel"><h3>Your habits</h3>
    {!pairs.length && <p className="muted">Open a trade in Journal and add a note to start.</p>}
    {[['Mistakes', n => n.mistakes || []], ['Setups', n => [n.setup]], ['Feelings', n => [n.mood]]].map(([title, keys]) => {
      const rows = rank(keys)
      return rows.length > 0 && <div key={title}><p className="muted">{title}</p>
        {rows.map(([k, n, c]) => <div className="row" key={k}><span>{k} <small>×{c}</small></span><b className={cls(n)}>{$(n)}</b></div>)}</div>
    })}
    {pairs.length > 0 && <small className="muted">From {pairs.length} of {trades.length} trades. A few trades are not yet a pattern.</small>}
  </section>
}

export function Overview({ trades, accounts, cash, notes }) {
  const [days, setDays] = useState(0)
  const list = byTime(since(trades, days))
  const start = accounts.reduce((s, a) => s + Number(byTime(cash.filter(c => c.account_id === a.id).map(c => ({ ...c, closed: c.at }))).find(c => c.amount > 0)?.amount || 0), 0)
  const net = total(list), wins = list.filter(t => t.net > 0), losses = list.filter(t => t.net < 0)
  const before = total(trades) - total(since(trades, days))
  let run = 0, peak = start + before, dd = 0, ddp = 0
  const curve = [{ date: 'Start', pnl: 0 }, ...list.map(t => {
    run += Number(t.net)
    const eq = start + before + run
    peak = Math.max(peak, eq)
    if (peak - eq > dd) { dd = peak - eq; ddp = peak > 0 ? dd / peak * 100 : 0 }
    return { date: day(t).slice(5), pnl: +run.toFixed(2) }
  })]
  const dayList = Object.entries(group(list, day)).map(([d, a]) => [d, total(a)]).sort((a, b) => b[1] - a[1])
  const symbols = Object.entries(group(list, t => t.symbol)).map(([s, a]) => [s, total(a), a.length])
  const max = Math.max(1, ...symbols.map(s => Math.abs(s[1])))
  const synced = accounts.map(a => a.last_sync).filter(Boolean).sort().pop()
  return <>
    <p className="muted">{synced ? 'Last sync ' + new Date(synced).toLocaleString() : 'Not synced yet'}</p>
    <div className="chips">{[[7, '7D'], [30, '30D'], [90, '90D'], [0, 'All']].map(([n, l]) => <button key={l} aria-pressed={n === days} onClick={() => setDays(n)}>{l}</button>)}</div>
    <section className="panel profit">
      <span className="muted">Net trading P&L</span>
      <h2 className={cls(net)}>{$(net)}</h2>
      <p className="muted">{start ? `${(net / start * 100).toFixed(1)}% of $${start.toFixed(0)} starting balance, ` : ''}{list.length} trades</p>
      <ResponsiveContainer height={180}><AreaChart data={curve}>
        <XAxis dataKey="date" stroke="#b4a9d9" /><YAxis hide domain={['auto', 'auto']} />
        <Tooltip contentStyle={{ background: '#140a2e', border: 0 }} />
        <Area dataKey="pnl" stroke="#e05cff" strokeWidth={3} fill="#8b3dff33" />
      </AreaChart></ResponsiveContainer>
    </section>
    <div className="cards">
      <Card label="Win rate" value={list.length ? (wins.length / list.length * 100).toFixed(1) + '%' : 'n/a'} sub={`${wins.length} won, ${losses.length} lost`} />
      <Card label="Profit factor" value={losses.length ? (total(wins) / -total(losses)).toFixed(2) : 'n/a'} />
      <Card label="Trades" value={list.length} sub={`${dayList.length} trading days`} />
      <Card label="Average win" n={1} value={wins.length ? $(total(wins) / wins.length) : 'n/a'} />
      <Card label="Average loss" n={-1} value={losses.length ? $(total(losses) / losses.length) : 'n/a'} />
      <Card label="Max drawdown" n={-dd} value={start ? ddp.toFixed(1) + '%' : $(-dd)} sub={$(-dd) + ', closed trades'} />
    </div>
    {symbols.length > 0 && <section className="panel"><h3>By instrument</h3>
      {symbols.map(([s, n, c]) => <div className="bar" key={s}><span>{s}<small> ×{c}</small></span><i><em className={cls(n)} style={{ width: Math.abs(n) / max * 100 + '%' }} /></i><b className={cls(n)}>{$(n)}</b></div>)}
    </section>}
    {dayList.length > 0 && <div className="cards two">
      {[['Best day', dayList[0]], ['Worst day', dayList.at(-1)]].map(([l, [d, n]]) => <Card key={l} label={l} n={n} value={$(n)} sub={fmt(d, { month: 'short', day: 'numeric' })} />)}
    </div>}
    <Habits trades={list} notes={notes} />
    <p className="muted">{list.length < 20 ? `Patterns need more history: ${list.length} of 20 trades.` : ['buy', 'sell'].map(s => `${s} trades: ${$(total(list.filter(t => t.side === s)))}`).join(', ')}</p>
  </>
}

export function Journal({ trades, accounts, notes, onNote, onLog, onDelete }) {
  const [sel, setSel] = useState(null)
  const [f, setF] = useState({ days: '30', symbol: '', side: '', result: '', q: '', sort: 'new' })
  const [open, setOpen] = useState(false)
  const [msg, setMsg] = useState('')
  const set = k => v => setF({ ...f, [k]: v })
  const list = byTime(since(trades, +f.days)).filter(t => (!f.symbol || t.symbol === f.symbol) && (!f.side || t.side === f.side)
    && (!f.result || (f.result === 'win' ? t.net > 0 : t.net < 0)) && t.symbol.toLowerCase().includes(f.q.toLowerCase()))
  if (f.sort === 'new') list.reverse()
  const symbols = [...new Set(trades.map(t => t.symbol))]
  async function save(e) {
    e.preventDefault()
    const v = Object.fromEntries(new FormData(e.target))
    const closed = v.closed + 'Z'
    const error = await onLog({ ...v, symbol: v.symbol.toUpperCase(), opened: closed, closed })
    setMsg(error ? error.message : ''); if (!error) setOpen(false)
  }
  return <>
    <div className="chips"><button onClick={() => setOpen(!open)}>{open ? 'Cancel' : 'Log trade'}</button></div>
    {open && <form className="panel form" onSubmit={save}>
      <label>Account<select name="account_id">{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label>Symbol<input name="symbol" required /></label>
      <label>Side<select name="side"><option>buy</option><option>sell</option></select></label>
      <label>Lots<input name="volume" type="number" step="any" required /></label>
      <label>Net result (USD)<input name="net" type="number" step="any" required /></label>
      <label>Closed<input name="closed" type="datetime-local" required /></label>
      <button>Save trade</button><p role="status">{msg}</p></form>}
    <div className="filters">
      <input placeholder="Search symbol" aria-label="Search symbol" value={f.q} onChange={e => set('q')(e.target.value)} />
      <Pick value={f.days} set={set('days')} options={[['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['0', 'All time']]} />
      <Pick value={f.symbol} set={set('symbol')} options={[['', 'All instruments'], ...symbols.map(s => [s, s])]} />
      <Pick value={f.side} set={set('side')} options={[['', 'Buy and sell'], ['buy', 'Buy'], ['sell', 'Sell']]} />
      <Pick value={f.result} set={set('result')} options={[['', 'Profit and loss'], ['win', 'Profit'], ['loss', 'Loss']]} />
      <Pick value={f.sort} set={set('sort')} options={[['new', 'Newest first'], ['old', 'Oldest first']]} />
    </div>
    <div className="cards">
      <Card label="Net P&L" n={total(list)} value={$(total(list))} />
      <Card label="Win rate" value={list.length ? (list.filter(t => t.net > 0).length / list.length * 100).toFixed(1) + '%' : 'n/a'} />
      <Card label="Trades" value={list.length} />
    </div>
    {!list.length && <p className="panel">No trades match these filters.</p>}
    {Object.entries(group(list, day)).map(([d, a]) => <section key={d}>
      <h3 className="row">{fmt(d, { weekday: 'short', month: 'short', day: 'numeric' })}<span className={cls(total(a))}>{$(total(a))}</span></h3>
      <div className="panel">{a.map(t => <div key={t.id}><div className="row trade" role="button" tabIndex="0" aria-expanded={sel === t.id}
        onClick={() => setSel(sel === t.id ? null : t.id)} onKeyDown={e => e.key === 'Enter' && setSel(sel === t.id ? null : t.id)}>
        <div><b>{t.symbol}</b> <small>{t.side} {t.volume}</small><br /><small>{t.position_id
          ? `${fmt(t.opened, { hour: '2-digit', minute: '2-digit' })} to ${fmt(t.closed, { hour: '2-digit', minute: '2-digit' })}, ${held(t)}`
          : <>Logged by hand <button className="ghost" onClick={e => { e.stopPropagation(); if (confirm('Delete this trade?')) onDelete(t.id) }}>Delete</button></>}</small></div>
        <b className={cls(t.net)}>{$(Number(t.net))}<br /><small className="muted">{notes.some(n => n.trade_id === t.id) ? 'Edit note' : 'Add note'}</small></b></div>
        {sel === t.id && <Note trade={t} note={notes.find(n => n.trade_id === t.id)} onNote={onNote} />}</div>)}</div>
    </section>)}
  </>
}

export function Calendar({ trades }) {
  const [m, setM] = useState(() => { const d = new Date(); return [d.getFullYear(), d.getMonth()] })
  const first = new Date(Date.UTC(...m, 1)), key = first.toISOString().slice(0, 7)
  const list = trades.filter(t => t.closed.startsWith(key)), days = group(list, day)
  const length = new Date(Date.UTC(m[0], m[1] + 1, 0)).getUTCDate(), offset = (first.getUTCDay() + 6) % 7
  const move = n => { const d = new Date(m[0], m[1] + n); setM([d.getFullYear(), d.getMonth()]) }
  const weeks = group(list, t => Math.ceil((+t.closed.slice(8, 10) + offset) / 7))
  const green = Object.values(days).filter(a => total(a) > 0).length
  return <>
    <div className="row"><button className="ghost" aria-label="Previous month" onClick={() => move(-1)}>‹</button>
      <h2>{fmt(first, { month: 'long', year: 'numeric' })}</h2>
      <button className="ghost" aria-label="Next month" onClick={() => move(1)}>›</button></div>
    <div className="cards">
      <Card label="Monthly net" n={total(list)} value={$(total(list))} sub={`${list.length} trades`} />
      <Card label="Trading days" value={Object.keys(days).length} />
      <Card label="Profitable days" value={green} />
    </div>
    <div className="panel cal">
      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <small key={i}>{d}</small>)}
      {Array.from({ length: offset }, (_, i) => <span key={'b' + i} />)}
      {Array.from({ length }, (_, i) => {
        const a = days[`${key}-${String(i + 1).padStart(2, '0')}`], n = a && total(a)
        return <div key={i} className={a ? cls(n) : ''}>{i + 1}<small>{a ? (n < 0 ? '-' : '+') + Math.abs(n).toFixed(0) : ''}</small></div>
      })}
    </div>
    {Object.entries(weeks).sort((a, b) => a[0] - b[0]).map(([w, a]) => <div className="panel row" key={w}><span>Week {w}, {a.length} trades</span><b className={cls(total(a))}>{$(total(a))}</b></div>)}
  </>
}

export function Money({ expenses, payouts }) {
  const sum = a => a.reduce((s, x) => s + Number(x.amount), 0)
  const spent = sum(expenses), paid = sum(payouts.filter(p => p.status === 'received'))
  const data = [{ name: 'Expenses', value: spent, color: '#ff5c8a' }, { name: 'Payouts received', value: paid, color: '#4dffb4' }]
  if (!spent && !paid) return <p className="panel">Add an expense or a received payout to see the chart.</p>
  return <section className="panel">
    <ResponsiveContainer height={240}><PieChart>
      <Pie data={data} dataKey="value" innerRadius={70} outerRadius={105} stroke="none">{data.map(d => <Cell key={d.name} fill={d.color} />)}</Pie>
      <Tooltip formatter={v => '$' + v.toFixed(2)} contentStyle={{ background: '#140a2e', border: 0 }} itemStyle={{ color: '#f6f2ff' }} />
    </PieChart></ResponsiveContainer>
    {data.map(d => <div className="row" key={d.name}><span style={{ color: d.color }}>● {d.name}</span><b>${d.value.toFixed(2)}</b></div>)}
    <div className="row"><span>Net cash profit</span><b className={cls(paid - spent)}>{$(paid - spent)}</b></div>
  </section>
}
