'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { analyticsWindow, csvText, readAnalyticsFilters } from '@/lib/analytics';
import { money } from '@/lib/workspace';
import { Modal } from './modal';
import s from './financial-analytics.module.css';

const endpoint = '/admin/finance';
const orderScopes = { all: 'All orders', 'awaiting-verification': 'Awaiting verification', 'verified-awaiting-pickup': 'Verified, awaiting pickup', 'picked-up': 'Picked up' } as const;
const scopeDescriptions = {
  all: 'Uses order dates and excludes cancellations. Unpaid or unverified orders are included in the projection, not in confirmed payments.',
  'awaiting-verification': 'Uses order dates. These orders are unpaid or unverified, so their value is projected and has not been confirmed as received.',
  'verified-awaiting-pickup': 'Uses order dates. Includes paid orders in Received, Preparing, or Ready for pickup. Profit is still an estimate.',
  'picked-up': 'Uses pickup dates for paid orders marked Picked up.',
} as const;
const categories = ['Booth rental', 'Transportation', 'Equipment and supplies', 'Payment processing fees', 'Marketing', 'Utilities', 'Packaging', 'Other operational expenses'];
const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' });
const day = () => dateFormat.format(new Date());
const integer = new Intl.NumberFormat('id-ID');
const rp = (x: number | null) => x === null ? 'Incomplete' : x < 0 ? `−${money(-x)}` : money(x);
const percent = (x: number | null) => x === null ? 'Not available' : `${integer.format(x)}%`;
type Event = { id: string; name: string; day: string; active: boolean };
type Target = { key: string; name: string; kind: string; product: string | null; options?: string[] };
type Version = { id: string; key: string; effectiveOn: string; amount: number; included: string[]; evidence: string };
type Settings = { targets: Target[]; versions: Version[]; events: Event[]; references: { name: string; amount: number; key: string | null }[] };

function standaloneCostTargets({ targets, versions }: Settings, today: string) {
  const current = new Map<string, Version>();
  for (const version of versions) {
    const previous = current.get(version.key);
    if (version.effectiveOn <= today && (!previous || version.effectiveOn > previous.effectiveOn)) current.set(version.key, version);
  }
  const bundled = new Set(targets.filter(target => target.kind === 'Product').flatMap(target => current.get(target.key)?.included ?? []));
  return targets.filter(target => !(['Base', 'Broth', 'Filling'].includes(target.kind) && bundled.has(target.key)));
}

type Expense = { id: string; eventId: string | null; day: string; category: string; description: string; amount: number; notes: string; revision: number };
type Totals = { gross: number; discounts: number; adjustments: number; packaging: number; tax: number; delivery: number; netRevenue: number; knownHpp: number; hpp: number | null; grossProfit: number | null; expenses: number; netProfit: number | null; margin: number | null };
type Profit = { key: string; name: string; kind: string; units: number; netRevenue: number; knownHpp: number; hpp: number | null; grossProfit: number | null; margin: number | null };
type Report = { summary: Totals; orders: { total: number; paid: number; pending: number; paidRevenue: number; pendingRevenue: number }; rows: Profit[]; trend: (Totals & { day: string })[]; expenses: Expense[]; postedAdjustments: { id: string; orderId: string; day: string; kind: string; merchandise: number; packaging: number; tax: number; delivery: number; evidence: string; status: string }[]; expenseBreakdown: { name: string; amount: number }[]; quality: { undated: number; paidCancellations: number; awaitingPickup: number; legacyLines: number; estimatedLines: number; expensesConfirmed: boolean; unresolvedComponents: { key: string; name: string }[] } };
type Editor = { kind: 'expense'; item?: Expense } | { kind: 'delete'; item: Expense } | { kind: 'hpp'; item?: Target; reference?: number } | { kind: 'event' | 'adjustment' | 'reconcile' | 'review' };

function exportCsv(name: string, rows: (string | number)[][]) {
  const url = URL.createObjectURL(new Blob(['\uFEFF', csvText(rows)], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a'); link.href = url; link.download = `delisoy-${name}.csv`; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function EventOptions({ events }: { events: Event[] }) {
  return events.map(event => <option key={event.id} value={event.id}>{event.name} · {event.day}</option>);
}

function EditorDialog({ editor, settings, close, save, scope }: { editor: Editor; settings: Settings; close: () => void; save: (path: string, method: string, body: unknown) => Promise<void>; scope: Record<string, string> }) {
  const [key, setKey] = useState(editor.kind === 'hpp' ? editor.item?.key ?? '' : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const target = settings.targets.find(item => item.key === key);
  const prior = settings.versions.find(item => item.key === key && item.effectiveOn <= day());
  const titles = { expense: editor.kind === 'expense' && editor.item ? 'Edit Expense' : 'Add Expense', delete: 'Delete Expense?', hpp: 'Add HPP Version', event: 'Add Bazaar Event', adjustment: 'Record Sales Adjustment', reconcile: 'Reconcile Historical Order', review: 'Confirm Expense Coverage' };
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError('');
    const data = new FormData(e.currentTarget);
    const v = (name: string) => String(data.get(name) ?? '');
    try {
      switch (editor.kind) {
        case 'expense': await save(editor.item ? `/expenses/${editor.item.id}` : '/expenses', editor.item ? 'PUT' : 'POST', { day: v('day'), eventId: v('event') || null, category: v('category'), description: v('description'), amount: Number(v('amount')), notes: v('notes'), ...(editor.item ? { revision: editor.item.revision } : {}) }); break;
        case 'delete': await save(`/expenses/${editor.item.id}`, 'DELETE', { revision: editor.item.revision }); break;
        case 'hpp': await save('/hpp', 'POST', { key, effectiveOn: v('day'), amount: Number(v('amount')), included: data.getAll('included'), evidence: v('evidence') }); break;
        case 'event': await save('/events', 'POST', { name: v('name'), day: v('day') }); break;
        case 'adjustment': await save('/adjustments', 'POST', { orderId: v('order'), day: v('day'), kind: v('kind'), merchandise: Number(v('merchandise')), packaging: Number(v('packaging')), tax: Number(v('tax')), delivery: Number(v('delivery')), evidence: v('evidence') }); break;
        case 'reconcile': await save('/reconcile-order', 'PUT', { orderId: v('order'), ...(v('day') ? { day: v('day') } : {}), ...(v('event') ? { eventId: v('event') } : {}), evidence: v('evidence') }); break;
        case 'review': await save('/expense-review', 'PUT', scope); break;
      }
      close();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save. Try again.'); }
    finally { setBusy(false); }
  }
  return <Modal title={titles[editor.kind]} onClose={close} busy={busy} footer={<button className={s.primary} type="submit" form="finance-editor" disabled={busy}>{busy ? 'Saving…' : editor.kind === 'delete' ? 'Delete expense' : editor.kind === 'review' ? 'Confirm coverage' : 'Save record'}</button>}>
    <form id="finance-editor" className={s.fields} onSubmit={submit}>
      {editor.kind === 'expense' && <>
        <label>Expense date<input required type="date" name="day" max={day()} defaultValue={editor.item?.day ?? day()} /></label>
        <label>Category<select name="category" defaultValue={editor.item?.category}>{categories.map(category => <option key={category}>{category}</option>)}</select></label>
        <label>Description<input name="description" required minLength={2} maxLength={160} defaultValue={editor.item?.description} /></label>
        <label>Amount (IDR)<input name="amount" required type="number" min={1} max={2147483647} step={1} defaultValue={editor.item?.amount} /></label>
        <label>Bazaar event<select name="event" defaultValue={editor.item ? editor.item.eventId ?? '' : scope.event === 'unassigned' ? '' : scope.event}><option value="">Unassigned</option><EventOptions events={settings.events} /></select></label>
        <label>Notes (optional)<textarea name="notes" maxLength={500} defaultValue={editor.item?.notes} /></label>
        <p>Record packaging costs only if they aren’t already in HPP. Don’t enter ingredient purchases that are already counted through HPP.</p>
      </>}
      {editor.kind === 'delete' && <p>Remove {editor.item.description} ({rp(editor.item.amount)}) from the expense register? The removal will be recorded in the audit log.</p>}
      {editor.kind === 'hpp' && <>
        <label>Cost item<select name="target" required value={key} onChange={e => setKey(e.target.value)}><option value="">Select an item</option>{standaloneCostTargets(settings, day()).map(item => <option key={item.key} value={item.key}>{item.kind}: {item.name}{item.product ? ` · ${item.product}` : ''}</option>)}</select></label>
        <label>Effective from<input required type="date" name="day" defaultValue={day()} /></label>
        <label>HPP per selling unit (IDR)<input key={key} name="amount" required type="number" min={0} max={100000000} step={1} defaultValue={editor.reference ?? prior?.amount} /></label>
        {!!target?.options?.length && <fieldset key={key}><legend>Options already included in this product’s HPP</legend>{target.options.map(id => <label className={s.check} key={id}><input type="checkbox" name="included" value={id} defaultChecked={prior?.included.includes(id)} />{settings.targets.find(x => x.key === id)?.name ?? id}</label>)}</fieldset>}
        <label>Cost source or evidence<input required name="evidence" minLength={2} maxLength={300} /></label>
        <p>Verify any reference amount before saving. A new version never changes an existing pickup snapshot. Add-ons included in a product’s HPP have no additional cost on that sale.</p>
      </>}
      {editor.kind === 'event' && <><label>Event name<input required name="name" minLength={2} maxLength={80} /></label><label>Event date<input required name="day" type="date" /></label></>}
      {(editor.kind === 'adjustment' || editor.kind === 'reconcile') && <>
        <label>Order ID<input required name="order" maxLength={40} /></label>
        <label>{editor.kind === 'reconcile' ? 'Verified pickup date (optional)' : 'Date recorded (WIB)'}<input name="day" type="date" max={day()} required={editor.kind === 'adjustment'} defaultValue={editor.kind === 'adjustment' ? day() : undefined} /></label>
        {editor.kind === 'reconcile' ? <label>Verified event (optional)<select name="event"><option value="">Leave unchanged</option><EventOptions events={settings.events} /></select></label> : <>
          <label>Adjustment type<select name="kind"><option>Refund</option><option>Sales adjustment</option></select></label>
          {['merchandise', 'packaging', 'tax', 'delivery'].map(name => <label className={s.cap} key={name}>{name} (IDR)<input name={name} type="number" min={0} step={1} max={2147483647} defaultValue={0} /></label>)}
          <p>Use actual amounts and a unique receipt reference. This records a reduction; it does not send money or change the order status.</p>
        </>}
        <label>Evidence or receipt reference<input required name="evidence" minLength={2} maxLength={300} /></label>
      </>}
      {editor.kind === 'review' && <><p>Confirm that all operating expenses for {scope.from} to {scope.to} (WIB) are recorded for this event scope.</p><label className={s.check}><input type="checkbox" required />I checked this period against the expense records.</label></>}
      {error && <p role="alert" className={s.error}>{error}</p>}
    </form>
  </Modal>;
}

const rowFields = ['Item', 'Units sold', 'Net revenue (IDR)', 'HPP (IDR)', 'Gross profit (IDR)', 'Gross margin (%)'];
function Ledger({ title, rows, render, headers }: { title: string; rows: readonly { id: string }[]; render: (id: string) => ReactNode; headers: string[] }) {
  const [page, setPage] = useState(0);
  const last = Math.max(0, Math.ceil(rows.length / 20) - 1);
  const current = Math.min(last, page);
  if (!rows.length) return <p className={s.help}>No records match these filters.</p>;
  return <><div className={s.tableBox} tabIndex={0} role="region" aria-label={`${title} scroll area`}>
    <table aria-label={title}><thead><tr>{headers.map(x => <th key={x} scope="col">{x}</th>)}</tr></thead><tbody>{rows.slice(current * 20, current * 20 + 20).map(row => <tr key={row.id}>{render(row.id)}</tr>)}</tbody></table>
  </div>{last > 0 && <div className={s.actions}><button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button><span>Page {current + 1} of {last + 1}</span><button type="button" disabled={current === last} onClick={() => setPage(current + 1)}>Next</button></div>}</>;
}

function Bars({ title, values, note }: { title: string; values: { name: string; amount: number }[]; note?: string }) {
  const scale = Math.max(1, ...values.map(x => Math.abs(x.amount)));
  const signed = values.some(x => x.amount < 0);
  return <figure className={s.panel}><figcaption>{title}</figcaption>{note && <p className={s.help}>{note}</p>}{values.length ? <ol className={s.bars}>{values.map(({ name, amount }, i) => <li key={`${name}:${i}`}>
    <div><span>{name}</span><strong className={amount < 0 ? s.loss : undefined}>{rp(amount)}</strong></div>
    <div className={s.track} data-signed={signed} aria-hidden="true"><span data-negative={amount < 0} style={{ width: `${Math.abs(amount) / scale * (signed ? 50 : 100)}%` }} /></div>
  </li>)}</ol> : <p className={s.help}>No reportable values for this period.</p>}</figure>;
}

function Trend({ points }: { points: Report['trend'] }) {
  const series = [{ key: 'netRevenue', label: 'Net revenue' }, { key: 'hpp', label: 'HPP' }, { key: 'grossProfit', label: 'Gross profit' }] as const;
  if (!points.length) return <figure className={s.panel}><figcaption>Revenue, HPP &amp; Gross Profit</figcaption><p className={s.help}>No recorded activity in this period.</p></figure>;
  if (points.length === 1) {
    const point = points[0];
    return <Bars title={`Revenue, HPP & Gross Profit · ${point.day} WIB`} values={series.flatMap(({ key, label }) => point[key] === null ? [] : [{ name: label, amount: point[key] }])} note={point.hpp === null ? 'HPP and gross profit are incomplete for this day.' : undefined} />;
  }
  const values = points.flatMap(x => series.map(y => x[y.key] ?? 0));
  const low = Math.min(0, ...values), high = Math.max(1, ...values);
  const first = Date.parse(points[0].day), last = Date.parse(points.at(-1)!.day);
  const x = (d: string) => first === last ? 280 : 12 + 536 * (Date.parse(d) - first) / (last - first);
  const y = (v: number) => 135 - 120 * (v - low) / (high - low);
  return <figure className={s.panel}><figcaption>Revenue, HPP &amp; Gross Profit</figcaption><p className={s.help}>Recorded activity by day (WIB). Missing HPP or profit is not plotted.</p>
    <svg viewBox="0 0 560 150" width="560" height="150" className={s.timeline} aria-hidden="true">
      {[...new Set([low, 0, high])].map(value => <g key={value}><line x1="0" x2="560" y1={y(value)} y2={y(value)} className={value === 0 ? s.zero : s.gridLine} /></g>)}
      {series.map(({ key }) => <g key={key} data-series={key}>{points.map((point, i) => {
        const value = point[key], prev = points[i - 1];
        return value !== null && <g key={point.day}>{prev && prev[key] !== null && <line x1={x(prev.day)} x2={x(point.day)} y1={y(prev[key])} y2={y(value)} />}<circle cx={x(point.day)} cy={y(value)} r="2" /></g>;
      })}</g>)}
    </svg>
    <div className={s.chartLabels}><span>{points[0].day}</span><span>Scale: {rp(low)} to {rp(high)}</span><span>{points.at(-1)?.day}</span></div>
    <ul className={s.legend}>{series.map(x => <li key={x.key} data-series={x.key}>{x.label}</li>)}</ul>
    <details><summary>View daily figures</summary><Ledger title="Daily financial figures" rows={points.map(p => ({ id: p.day }))} headers={['Date', ...series.map(x => x.label)]} render={id => <><th scope="row">{id}</th>{series.map(({ key }) => <td key={key}>{rp(points.find(x => x.day === id)![key])}</td>)}</>} /></details>
  </figure>;
}

export function FinancialAnalytics() {
  const params = useSearchParams();
  const client = useQueryClient();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [eventBusy, setEventBusy] = useState(false);
  const [sort, setSort] = useState('profit');
  const [category, setCategory] = useState('');
  const [costSearch, setCostSearch] = useState('');
  const window = analyticsWindow(readAnalyticsFilters(new URLSearchParams({ range: params.get('finRange') ?? 'month', from: params.get('finFrom') ?? '', to: params.get('finTo') ?? '' })));
  const event = params.get('finEvent') ?? '';
  const mode = (Object.keys(orderScopes) as (keyof typeof orderScopes)[]).find(key => key === params.get('finMode')) ?? 'all';
  const projection = mode !== 'picked-up';
  const scope = window && Number.isFinite(window.start) ? { from: dateFormat.format(new Date(window.start)), to: dateFormat.format(new Date(window.end - 1)), ...(event ? { event } : {}) } : null;
  const valid = !!scope && Date.parse(scope.to) - Date.parse(scope.from) <= 366 * 86400000;
  const settings = useQuery({ queryKey: ['finance-settings'], queryFn: () => api<Settings>(`${endpoint}/settings`) });
  const report = useQuery({ queryKey: ['finance', scope, mode], queryFn: () => api<Report>(`${endpoint}?${new URLSearchParams({ ...scope!, mode })}`), enabled: valid });
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(location.search);
    if (value) next.set(key, value); else next.delete(key);
    history.replaceState(null, '', `/analytics?${next}`);
  };
  const data = report.data;
  const configured = settings.data;
  const overview = data?.summary;
  const quality = data?.quality;
  const orders = data?.orders;
  const costTargets = configured ? standaloneCostTargets(configured, day()) : [];
  const eventName = (id: string | null) => configured?.events.find(event => event.id === id)?.name ?? 'Unassigned';
  const expenses = data?.expenses.filter(x => !category || x.category === category) ?? [];
  const headline: { label: string; value: number | null; ratio?: boolean }[] = overview ? [
    { label: 'Gross Sales', value: overview.gross }, { label: projection ? 'Projected Net Revenue' : 'Net Revenue', value: overview.netRevenue }, { label: projection ? 'Estimated HPP' : 'Total HPP / COGS', value: overview.hpp }, { label: projection ? 'Estimated Gross Profit' : 'Gross Profit', value: overview.grossProfit }, { label: 'Operating Expenses', value: overview.expenses }, { label: projection ? 'Estimated Net Profit' : 'Net Profit', value: overview.netProfit }, { label: projection ? 'Estimated Net Profit Margin' : 'Net Profit Margin', value: overview.margin, ratio: true },
  ] : [];
  const ranked = (kind: string) => (data?.rows.filter(x => x.kind === kind) ?? []).toSorted((a, b) => {
    const key = sort === 'sales' ? 'netRevenue' : sort === 'margin' ? 'margin' : 'grossProfit';
    const first = a[key], second = b[key];
    return first === null ? second === null ? a.name.localeCompare(b.name) : 1 : second === null ? -1 : (sort === 'loss' ? first - second : second - first) || a.name.localeCompare(b.name);
  });
  const exportsReady = !!data && valid && !report.isError && !report.isFetching;
  const csvHeader = () => [['Report period (WIB)', `${scope?.from} to ${scope?.to}`], ['Order scope', `${orderScopes[mode]} · ${projection ? 'projection by order date' : 'by pickup date'}`], ['Event', event ? eventName(event) : 'All events'], ['Expense coverage', quality?.expensesConfirmed ? 'Reviewed' : 'Not reviewed'], ['Lines with estimated HPP', quality?.estimatedLines ?? 0], ['Undated pickups', quality?.undated ?? 0], ['Unreconciled paid cancellations', quality?.paidCancellations ?? 0], []];
  const csvValue = (x: number | null) => x ?? 'Incomplete';
  async function save(path: string, method: string, body: unknown) {
    await api(endpoint + path, method, body);
    await Promise.all([client.invalidateQueries({ queryKey: ['finance'] }), client.invalidateQueries({ queryKey: ['finance-settings'] })]);
    setNotice('Financial record saved.');
  }
  function profitability(kind: string, title: string) {
    const rows = ranked(kind);
    const byId = new Map(rows.map(x => [x.key, x]));
    return <section className={s.panel}>
      <div className={s.sectionHead}><h2>{title}</h2><button type="button" disabled={!exportsReady} onClick={() => exportCsv(`${kind.toLowerCase()}-profitability`, [...csvHeader(), rowFields, ...rows.map(x => [x.name, x.units, x.netRevenue, csvValue(x.hpp), csvValue(x.grossProfit), csvValue(x.margin)])])}>Export CSV</button></div>
      <Ledger title={title} rows={rows.map(x => ({ id: x.key }))} headers={rowFields} render={id => { const x = byId.get(id)!; return <><th scope="row">{x.name}</th><td>{integer.format(x.units)}</td><td>{rp(x.netRevenue)}</td><td>{rp(x.hpp)}</td><td className={(x.grossProfit ?? 0) < 0 ? s.loss : undefined}>{rp(x.grossProfit)}</td><td>{percent(x.margin)}</td></>; }} />
    </section>;
  }
  return <article className={s.finance}>
    <header className={s.sectionHead}><div><h1>Financial Analytics</h1><p>Estimate revenue and profit from incoming orders, or review completed pickups.</p></div><div className={s.actions}><button type="button" onClick={() => { void report.refetch(); void settings.refetch(); }} disabled={!valid || report.isFetching}>Refresh</button><button type="button" className={s.primary} disabled={!exportsReady} onClick={() => exportCsv('financial-summary', [...csvHeader(), ['Order count', orders!.total], ['Paid orders', orders!.paid], ['Unpaid or unverified orders', orders!.pending], ['Paid net merchandise (IDR)', orders!.paidRevenue], ['Unpaid or unverified net merchandise (IDR)', orders!.pendingRevenue], [], ['Metric', 'Value (IDR, except margin)'], ...headline.map(x => [x.label, csvValue(x.value)]), ['Discounts', overview!.discounts], ['Sales reductions', overview!.adjustments], ['Packaging charges', overview!.packaging], ['Tax collected', overview!.tax], ['Delivery charges', overview!.delivery], [projection ? 'HPP covered by available costs' : 'Known HPP', overview!.knownHpp]])}>Export summary</button></div></header>
    <div className={`${s.panel} ${s.actions} ${s.filters}`}>
      <label>Order scope<select value={mode} onChange={e => update('finMode', e.target.value === 'all' ? '' : e.target.value)}>{Object.entries(orderScopes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Reporting period<select value={params.get('finRange') ?? 'month'} onChange={e => update('finRange', e.target.value)}><option value="today">Today</option><option value="week">Last 7 days</option><option value="month">Last 30 days</option><option value="custom">Custom range</option></select></label>
      {params.get('finRange') === 'custom' && <><label>Start date<input type="date" value={params.get('finFrom') ?? ''} onChange={e => update('finFrom', e.target.value)} /></label><label>End date<input type="date" value={params.get('finTo') ?? ''} onChange={e => update('finTo', e.target.value)} /></label></>}
      <label>Bazaar event<select value={event} onChange={e => update('finEvent', e.target.value)}><option value="">All events</option><option value="unassigned">Unassigned</option><EventOptions events={configured?.events ?? []} /></select></label>
      {scope && <p>{scope.from} to {scope.to} · WIB</p>}
    </div>
    {!valid && <p role="status" className={s.help}>Choose valid dates covering at most 367 days.</p>}
    {valid && report.isPending && <p role="status" className={s.help}>Loading financial report…</p>}
    {report.isError && <p role="alert" className={s.error}>{report.error.message} Select Refresh to try again.</p>}
    {settings.isError && <p role="alert" className={s.error}>Could not load financial settings. <button type="button" onClick={() => void settings.refetch()}>Retry settings</button></p>}
    {quality && overview && orders && <>
      <aside className={s.coverage} aria-label="Financial data coverage">
        <h2>{projection ? orders.total ? 'Order Projection' : 'No Matching Orders in This Period' : !orders.total ? 'No Paid Pickups in This Period' : !quality.expensesConfirmed || quality.undated || quality.paidCancellations || overview.hpp === null ? 'Review Before Using These Figures' : 'Reporting Coverage'}</h2>
        <ul>
          <li>{scopeDescriptions[mode]}{!projection && !orders.total && <> <Link href="/orders?status=Ready&payment=Paid">View paid orders ready for pickup</Link>.</>}</li>
          {projection && !!quality.estimatedLines && <li>{integer.format(quality.estimatedLines)} order lines use reference HPP instead of locked pickup costs.</li>}
          <li>{quality.expensesConfirmed ? 'Expense records reviewed for this period.' : 'Expense coverage has not been confirmed. Net profit reflects recorded expenses only.'}</li>
          {mode !== 'all' && <li>Operating expenses are shared across order statuses for the selected dates and event. Don’t add net profit across filters.</li>}
          {!projection && !!quality.undated && <li>{quality.undated} legacy paid pickups before the period end have no verified pickup date and are excluded.</li>}
          {!!quality.paidCancellations && <li>{quality.paidCancellations} paid cancellations still need refund reconciliation. They are not sales.</li>}
          {!projection && !!quality.awaitingPickup && <li>{quality.awaitingPickup} paid orders before the period end are currently awaiting pickup and are not sales.</li>}
          {!!quality.legacyLines && <li>{quality.legacyLines} lines have no verified price breakdown; their revenue is shown under Unallocated Sales.</li>}
          {!!quality.unresolvedComponents.length && <li>Check HPP coverage: {quality.unresolvedComponents.map(x => x.name).join(', ')}.</li>}
        </ul>
      </aside>
      <section aria-labelledby="financial-overview"><h2 id="financial-overview">Financial Overview</h2>
        <p className={s.help}><strong>{integer.format(orders.total)} {projection ? 'orders' : 'paid pickups'}</strong>{projection && <> · {integer.format(orders.paid)} paid ({rp(orders.paidRevenue)}) · {integer.format(orders.pending)} unpaid or unverified ({rp(orders.pendingRevenue)})</>}</p>
        <dl className={s.metrics}>{headline.map(x => <div key={x.label} className={x.label.endsWith('Net Profit') ? s.focusMetric : undefined}><dt>{x.label}</dt><dd className={(x.value ?? 0) < 0 ? s.loss : undefined}>{x.ratio ? percent(x.value) : rp(x.value)}</dd>{x.label.includes('Net Profit') && x.value !== null && !quality.expensesConfirmed && <small>Based on recorded expenses</small>}</div>)}</dl>
        <p className={s.help}>Discounts {rp(overview.discounts)} · Sales reductions {rp(overview.adjustments)} · Packaging {rp(overview.packaging)} · Tax {rp(overview.tax)} · Delivery {rp(overview.delivery)}. Packaging, tax and delivery are tracked separately from merchandise revenue.</p>
      </section>
      <div className={s.charts}><Trend points={data!.trend} /><Bars title="Gross Profit by Product" values={data!.rows.filter(x => x.kind === 'Product' && x.grossProfit !== null).toSorted((a, b) => b.grossProfit! - a.grossProfit!).slice(0, 8).map(x => ({ name: x.name, amount: x.grossProfit! }))} /><Bars title="Operating Expenses by Category" values={data!.expenseBreakdown} /></div>
      <label className={s.sort}>Sort profitability<select value={sort} onChange={e => setSort(e.target.value)}><option value="profit">Highest profit</option><option value="loss">Lowest profit</option><option value="sales">Highest sales</option><option value="margin">Highest gross margin</option></select></label>
      {profitability('Product', 'Product Profitability')}{profitability('Add-on', 'Add-on Profitability')}
      {!!ranked('Unallocated').length && profitability('Unallocated', 'Unallocated Sales')}
    </>}
    {configured && <>
      <section className={s.panel}><div className={s.sectionHead}><h2>Operating Expenses</h2><div className={s.actions}><button type="button" onClick={() => setEditor({ kind: 'expense' })}>Add expense</button><button type="button" disabled={!exportsReady} onClick={() => exportCsv('expenses', [...csvHeader(), ['Category filter', category || 'All'], ['Displayed expense total (IDR)', expenses.reduce((sum, x) => sum + x.amount, 0)], [], ['Date', 'Category', 'Description', 'Amount (IDR)', 'Event', 'Notes'], ...expenses.map(x => [x.day, x.category, x.description, x.amount, eventName(x.eventId), x.notes])])}>Export CSV</button><button type="button" disabled={!exportsReady || !scope || scope.to >= day()} onClick={() => setEditor({ kind: 'review' })}>Confirm coverage</button></div></div>
        <div className={s.actions}><label>Expense category<select value={category} onChange={e => setCategory(e.target.value)}><option value="">All categories</option>{categories.map(x => <option key={x}>{x}</option>)}</select></label><p>{data ? `Filtered total: ${rp(expenses.reduce((sum, x) => sum + x.amount, 0))}` : 'No report loaded'}</p></div>
        <Ledger title="Operating expenses" rows={expenses} headers={['Date and description', 'Category', 'Event', 'Amount', 'Actions']} render={id => { const x = expenses.find(row => row.id === id)!; return <><th scope="row">{x.description}<small>{x.day}{x.notes ? ` · ${x.notes}` : ''}</small></th><td>{x.category}</td><td>{eventName(x.eventId)}</td><td>{rp(x.amount)}</td><td><div className={s.actions}><button type="button" aria-label={`Edit ${x.description}`} onClick={() => setEditor({ kind: 'expense', item: x })}>Edit</button><button type="button" aria-label={`Delete ${x.description}`} onClick={() => setEditor({ kind: 'delete', item: x })}>Delete</button></div></td></>; }} />
      </section>
      <section className={s.panel}><div className={s.sectionHead}><div><h2>Master HPP</h2><p>Set costs per selling unit. Broth, fillings, and other components already included in a product’s HPP don’t need a separate entry.</p></div><button type="button" onClick={() => setEditor({ kind: 'hpp' })}>Add HPP version</button></div>
        <label className={s.sort}>Find a cost item<input type="search" value={costSearch} onChange={e => setCostSearch(e.target.value)} /></label>
        <Ledger title="Master HPP" rows={costTargets.filter(x => `${x.kind} ${x.name} ${x.product ?? ''}`.toLowerCase().includes(costSearch.trim().toLowerCase())).map(x => ({ id: x.key }))} headers={['Item', 'Current HPP', 'Cost versions']} render={id => { const x = costTargets.find(item => item.key === id)!; const versions = configured.versions.filter(v => v.key === id); const current = versions.find(v => v.effectiveOn <= day()); return <><th scope="row">{x.name}<small>{x.kind}{x.product ? ` · ${x.product}` : ''}</small></th><td>{current ? rp(current.amount) : 'Not configured'}</td><td><button type="button" aria-label={`Add HPP version for ${x.name}`} onClick={() => setEditor({ kind: 'hpp', item: x })}>Add version</button>{versions.length > 0 && <details><summary>Cost history ({versions.length})</summary><ul>{versions.map(v => <li key={v.id}>{v.effectiveOn} · {rp(v.amount)} · {v.evidence}</li>)}</ul></details>}</td></>; }} />
        <details><summary>Spreadsheet reference costs (not approved)</summary><ul className={s.references}>{configured.references.map(x => <li key={x.name}><span>{x.name} · {rp(x.amount)}</span><button type="button" aria-label={`Review reference for ${x.name}`} onClick={() => setEditor({ kind: 'hpp', item: configured.targets.find(y => y.key === x.key), reference: x.amount })}>{x.key ? 'Review reference' : 'Map manually'}</button></li>)}</ul></details>
      </section>
      <section className={s.panel}><div className={s.sectionHead}><h2>Event &amp; Sales Reconciliation</h2><div className={s.actions}><button type="button" onClick={() => setEditor({ kind: 'event' })}>Add event</button><button type="button" onClick={() => setEditor({ kind: 'adjustment' })}>Record adjustment</button><button type="button" onClick={() => setEditor({ kind: 'reconcile' })}>Reconcile order</button></div></div>
        <p className={s.help}>The active event is attached to new transactions. Historical orders stay unassigned until verified.</p>
        <form className={s.actions} onSubmit={async e => { e.preventDefault(); const values = new FormData(e.currentTarget); setEventBusy(true); setActionError(''); try { await save('/active-event', 'PUT', { id: values.get('event') || null }); } catch (err) { setActionError(err instanceof Error ? err.message : 'Could not update event.'); } finally { setEventBusy(false); } }}>
          <label>Active event<select key={configured.events.find(x => x.active)?.id ?? 'none'} name="event" defaultValue={configured.events.find(x => x.active)?.id ?? ''}><option value="">No active event</option><EventOptions events={configured.events} /></select></label><button type="submit" disabled={eventBusy}>{eventBusy ? 'Saving…' : 'Set active event'}</button>
        </form>
        {data && <details><summary>Recorded adjustments ({data.postedAdjustments.length})</summary>
          <p className={s.help}>This list uses posting dates. {projection ? 'The projection applies reductions to orders in scope through the reporting end date.' : 'Pickup reporting recognizes reductions no earlier than pickup.'}</p>
          <Ledger title="Recorded adjustments" rows={data.postedAdjustments} headers={['Order and kind', 'Posted date', 'Merchandise', 'Other charges', 'Evidence']} render={id => {
            const x = data.postedAdjustments.find(row => row.id === id)!;
            return <><th scope="row">{x.orderId}<small>{x.kind} · {x.status}</small></th><td>{x.day}</td><td>{rp(x.merchandise)}</td><td>{rp(x.packaging + x.tax + x.delivery)}</td><td>{x.evidence}</td></>;
          }} />
        </details>}
      </section>
    </>}
    {actionError && <p role="alert" className={s.error}>{actionError}</p>}
    <p role="status" className="sr-only">{notice}</p>
    {editor && configured && <EditorDialog editor={editor} settings={configured} close={() => setEditor(null)} save={save} scope={scope ?? {}} />}
  </article>;
}
