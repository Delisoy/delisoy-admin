'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { analyticsWindow, csvText, readAnalyticsFilters, sources } from '@/lib/analytics';
import { money, sourceLabel } from '@/lib/workspace';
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
type CostTarget = { key: string; name: string; kind: 'Product' | 'Add-on'; price: number | null; portion?: string; defaultIncluded?: string[] };
type CostVersion = { id: string; key: string; amount: number; included: string[]; inactive?: boolean };
type Settings = { events: Event[]; targets: CostTarget[]; versions: CostVersion[]; revisions: Record<string, string> };

type Expense = { id: string; eventId: string | null; day: string; category: string; description: string; amount: number; notes: string; revision: number };
type Totals = { gross: number; discounts: number; adjustments: number; packaging: number; tax: number; delivery: number; netRevenue: number; knownHpp: number; hpp: number | null; grossProfit: number | null; expenses: number; netProfit: number | null; margin: number | null };
type Profit = { key: string; name: string; kind: string; units: number; netRevenue: number; revenueIncomplete: boolean; knownHpp: number; hpp: number | null; grossProfit: number | null; margin: number | null };
type Report = { summary: Totals; orders: { total: number; paid: number; pending: number; paidRevenue: number; pendingRevenue: number }; rows: Profit[]; trend: (Totals & { day: string })[]; expenses: Expense[]; postedAdjustments: { id: string; orderId: string; day: string; kind: string; merchandise: number; packaging: number; tax: number; delivery: number; evidence: string; status: string }[]; expenseBreakdown: { name: string; amount: number }[]; quality: { undated: number; paidCancellations: number; awaitingPickup: number; legacyLines: number; expensesConfirmed: boolean; unresolvedComponents: { key: string; name: string }[] } };
type OrderDetail = {
  productId: string; variant: string; verified: boolean; status: string;
  orderId: string; orderNumber: string; customerName: string; orderDay: string; saleDay: string; payment: string; activity: 'Sale' | 'Adjustment only';
  menu: string; quantity: number; addons: { name: string; unitsPerMenu: number; unitPrice: number | null }[] | null;
  menuUnitPrice: number | null; menuSales: number | null; addonSales: number | null;
  gross: number; discount: number; refund: number; salesReduction: number; netRevenue: number; hpp: number | null; grossProfit: number | null;
};
type MenuRow = { id: string; name: string; ordered: number; paid: number; revenue: number; hpp: number | null; pendingRevenue: number; grossProfit: number | null };
type Statement = { rows: MenuRow[]; netRevenue: number; hpp: number | null; grossProfit: number | null; expenses: number; netProfit: number | null; discounts: number; refunds: number; reductions: number };
type Editor = { kind: 'expense'; item?: Expense } | { kind: 'delete'; item: Expense } | { kind: 'event' | 'adjustment' | 'reconcile' | 'review' };

function MasterHpp({ settings, save, editing, setEditing }: { settings: Settings; save: (path: string, method: string, body: unknown) => Promise<void>; editing: CostTarget | null; setEditing: (target: CostTarget | null) => void }) {
  const [kind, setKind] = useState('Product');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const latest = (key: string) => settings.versions.find(x => x.key === key);
  const rows = settings.targets.filter(x => x.kind === kind);
  const current = editing ? latest(editing.key) : undefined;
  return <section id="master-hpp" className={s.panel}>
    <div className={s.sectionHead}><div><h2>Master HPP</h2><p>Set one cost per selling unit. Selling prices come from the catalog and are not changed here.</p></div>
      <label>Cost group<select value={kind} onChange={e => setKind(e.target.value)}><option value="Product">Main products</option><option value="Add-on">Add-ons</option></select></label>
    </div>
    <Ledger title="Master HPP" rows={rows.map(x => ({ id: x.key }))} headers={['Product / Add-on', 'Selling price', 'Current HPP', 'Actions']} render={id => {
      const row = rows.find(x => x.key === id)!;
      const version = latest(id);
      return <><th scope="row">{row.name}{row.portion && <small>{row.portion} per portion</small>}</th><td>{row.price === null ? 'Varies by product' : money(row.price)}</td><td>{version && !version.inactive ? money(version.amount) : 'Not configured'}</td><td><button type="button" aria-label={`Edit HPP for ${row.name}`} onClick={() => { setError(''); setEditing(row); }}>Edit HPP</button></td></>;
    }} />
    <p className={s.help}>Finance uses the latest saved HPP for all orders, including completed pickups.</p>
    {editing && <Modal title={`Edit HPP: ${editing.name}`} busy={busy} onClose={() => { if (!busy) setEditing(null); }} footer={<button type="submit" form="master-hpp-form" className={s.primary} disabled={busy}>{busy ? 'Saving…' : 'Save HPP'}</button>}>
      <form id="master-hpp-form" className={s.fields} onSubmit={async event => {
        event.preventDefault(); setBusy(true); setError('');
        const values = new FormData(event.currentTarget);
        try {
          const included = [...new Set([...(current?.included ?? []), ...(editing.defaultIncluded ?? [])])];
          await save('/hpp', 'POST', { key: editing.key, amount: Number(values.get('amount')), included, expectedVersion: settings.revisions[editing.key] ?? null });
          setEditing(null);
        } catch (error) { setError(error instanceof Error ? error.message : 'Could not save HPP. Try again.'); }
        finally { setBusy(false); }
      }}>
        <p>Selling price: {editing.price === null ? 'Varies by product' : money(editing.price)}{editing.portion ? ` · ${editing.portion} per portion` : ''}</p>
        <label>HPP per selling unit (IDR)<input name="amount" required type="number" step={1} min={0} max={100000000} defaultValue={current && !current.inactive ? current.amount : ''} /></label>
        {!!editing.defaultIncluded?.length && <p>Bowl HPP includes broth and any included fillings. Set HPP for paid add-ons separately.</p>}
        <p>Saving recalculates HPP and profit for past and future orders. Selling prices stay the same.</p>
        {error && <p role="alert" className={s.error}>{error}</p>}
      </form>
    </Modal>}
  </section>;
}

function exportCsv(name: string, rows: (string | number)[][]) {
  const url = URL.createObjectURL(new Blob(['\uFEFF', csvText(rows)], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a'); link.href = url; link.download = `delisoy-${name}.csv`; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function EventOptions({ events }: { events: Event[] }) {
  return events.map(event => <option key={event.id} value={event.id}>{event.name} · {event.day}</option>);
}

function EditorDialog({ editor, settings, close, save, scope }: { editor: Editor; settings: Settings; close: () => void; save: (path: string, method: string, body: unknown) => Promise<void>; scope: Record<string, string> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const titles = { expense: editor.kind === 'expense' && editor.item ? 'Edit Expense' : 'Add Expense', delete: 'Delete Expense?', event: 'Add Bazaar Event', adjustment: 'Record Sales Adjustment', reconcile: 'Reconcile Historical Order', review: 'Confirm Expense Coverage' };
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError('');
    const data = new FormData(e.currentTarget);
    const v = (name: string) => String(data.get(name) ?? '');
    try {
      switch (editor.kind) {
        case 'expense': await save(editor.item ? `/expenses/${editor.item.id}` : '/expenses', editor.item ? 'PUT' : 'POST', { day: v('day'), eventId: v('event') || null, category: v('category'), description: v('description'), amount: Number(v('amount')), notes: v('notes'), ...(editor.item ? { revision: editor.item.revision } : {}) }); break;
        case 'delete': await save(`/expenses/${editor.item.id}`, 'DELETE', { revision: editor.item.revision }); break;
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
  const series = [{ key: 'netRevenue', label: 'Net revenue' }, { key: 'hpp', label: 'HPP' }, { key: 'grossProfit', label: 'Gross profit' }, { key: 'netProfit', label: 'Net profit (recorded expenses)' }] as const;
  if (!points.length) return <figure className={s.panel}><figcaption>Revenue, HPP &amp; Gross Profit</figcaption><p className={s.help}>No recorded activity in this period.</p></figure>;
  if (points.length === 1) {
    const point = points[0];
    return <Bars title={`Financial performance · ${point.day} WIB`} values={series.flatMap(({ key, label }) => point[key] === null ? [] : [{ name: label, amount: point[key] }])} note={point.hpp === null ? 'HPP and profit are incomplete for this day.' : undefined} />;
  }
  const values = points.flatMap(x => series.map(y => x[y.key] ?? 0));
  const low = Math.min(0, ...values), high = Math.max(1, ...values);
  const first = Date.parse(points[0].day), last = Date.parse(points.at(-1)!.day);
  const x = (d: string) => first === last ? 280 : 12 + 536 * (Date.parse(d) - first) / (last - first);
  const y = (v: number) => 135 - 120 * (v - low) / (high - low);
  return <figure className={s.panel}><figcaption>Revenue, HPP &amp; Gross Profit</figcaption><p className={s.help}>Recorded activity by day (WIB). Missing HPP or profit is not plotted.</p>
    <ul className={s.legend} aria-label="Chart legend">{series.map(x => <li key={x.key} data-series={x.key}><svg width="48" height="16" viewBox="0 0 48 16" aria-hidden="true"><line x1="2" x2="46" y1="8" y2="8" /></svg><span>{x.label}</span></li>)}</ul>
    <svg viewBox="0 0 560 150" width="560" height="150" className={s.timeline} aria-hidden="true">
      {[...new Set([low, 0, high])].map(value => <g key={value}><line x1="0" x2="560" y1={y(value)} y2={y(value)} className={value === 0 ? s.zero : s.gridLine} /></g>)}
      {series.map(({ key }) => <g key={key} data-series={key}>{points.map((point, i) => {
        const value = point[key], prev = points[i - 1];
        return value !== null && <g key={point.day}>{prev && prev[key] !== null && <line x1={x(prev.day)} x2={x(point.day)} y1={y(prev[key])} y2={y(value)} />}<circle cx={x(point.day)} cy={y(value)} r="2" /></g>;
      })}</g>)}
    </svg>
    <div className={s.chartLabels}><span>{points[0].day}</span><span>Scale: {rp(low)} to {rp(high)}</span><span>{points.at(-1)?.day}</span></div>
    <p className={s.help}>Gross profit and net profit can overlap when no operating expenses are recorded.</p>
    <details><summary>View daily figures</summary><Ledger title="Daily financial figures" rows={points.map(p => ({ id: p.day }))} headers={['Date', ...series.map(x => x.label)]} render={id => <><th scope="row">{id}</th>{series.map(({ key }) => <td key={key}>{rp(points.find(x => x.day === id)![key])}</td>)}</>} /></details>
  </figure>;
}

export function FinancialAnalytics() {
  const params = useSearchParams();
  const client = useQueryClient();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [costEditor, setCostEditor] = useState<CostTarget | null>(null);
  const [menu, setMenu] = useState<MenuRow | null>(null);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [eventBusy, setEventBusy] = useState(false);
  const [exportingDetails, setExportingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState('');
  const [sort, setSort] = useState('profit');
  const [itemKind, setItemKind] = useState('All items');
  const [category, setCategory] = useState('');
  const range = params.get('finRange') ?? 'history';
  const historyView = range === 'history';
  const from = params.get('finFrom') ?? '';
  const to = params.get('finTo') ?? '';
  const window = historyView ? null : analyticsWindow(readAnalyticsFilters(new URLSearchParams({ range, from, to })));
  const event = params.get('finEvent') ?? '';
  const source = readAnalyticsFilters(params).source;
  const mode = (Object.keys(orderScopes) as (keyof typeof orderScopes)[]).find(key => key === params.get('finMode')) ?? 'all';
  const projection = mode !== 'picked-up';
  const rowFields = ['Item', projection ? 'Units ordered' : 'Units sold', 'Net revenue (IDR)', 'HPP (IDR)', 'Gross profit (IDR)', 'Gross margin (%)'];
  const scope = window && Number.isFinite(window.start) ? { from: dateFormat.format(new Date(window.start)), to: dateFormat.format(new Date(window.end - 1)), ...(event ? { event } : {}) } : null;
  const valid = historyView || (!!scope && Date.parse(scope.to) - Date.parse(scope.from) <= 366 * 86400000);
  const settings = useQuery({ queryKey: ['finance-settings'], queryFn: () => api<Settings>(`${endpoint}/settings`) });
  const reportParams = new URLSearchParams({ ...scope, mode, ...(source !== 'All' ? { source } : {}) });
  const reportPath = historyView ? `${endpoint}/history` : `${endpoint}?${reportParams}`;
  const report = useQuery({ queryKey: ['finance', reportPath], queryFn: () => api<Report & { statement?: Statement }>(reportPath), enabled: valid });
  const menuDetails = useQuery({ queryKey: ['finance', 'history-details', menu?.id], queryFn: () => api<OrderDetail[]>(`${endpoint}/history/order-details?${new URLSearchParams({ product: menu!.id })}`), enabled: historyView && !!menu });
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(location.search);
    if (value) next.set(key, value); else next.delete(key);
    history.replaceState(null, '', `/analytics?${next}`);
  };
  const data = report.data;
  const configured = settings.data;
  const overview = data?.summary;
  const statement = data?.statement;
  const quality = data?.quality;
  const orders = data?.orders;
  const eventName = (id: string | null) => configured?.events.find(event => event.id === id)?.name ?? 'Unassigned';
  const expenses = data?.expenses.filter(x => !category || x.category === category) ?? [];
  const headline: { label: string; value: number | null; ratio?: boolean }[] = statement ? [
    { label: 'Net revenue', value: statement.netRevenue }, { label: 'HPP', value: statement.hpp },
    { label: 'Gross profit', value: statement.grossProfit }, { label: 'Operating expenses', value: statement.expenses }, { label: 'Net profit', value: statement.netProfit },
  ] : overview ? [
    { label: 'Gross Sales', value: overview.gross }, { label: projection ? 'Projected Net Revenue' : 'Net Revenue', value: overview.netRevenue }, { label: projection ? 'Estimated HPP' : 'Total HPP / COGS', value: overview.hpp }, { label: projection ? 'Estimated Gross Profit' : 'Gross Profit', value: overview.grossProfit }, { label: 'Operating Expenses', value: overview.expenses }, { label: projection ? 'Estimated Net Profit' : 'Net Profit', value: overview.netProfit }, { label: projection ? 'Estimated Net Profit Margin' : 'Net Profit Margin', value: overview.margin, ratio: true },
  ] : [];
  const ranked = () => (data?.rows.filter(x => x.kind !== 'Unallocated' && (itemKind === 'All items' || x.kind === itemKind)) ?? []).toSorted((a, b) => {
    const key = sort === 'sales' ? 'netRevenue' : sort === 'margin' ? 'margin' : 'grossProfit';
    const first = key === 'netRevenue' && a.revenueIncomplete ? null : a[key];
    const second = key === 'netRevenue' && b.revenueIncomplete ? null : b[key];
    return first === null ? second === null ? a.name.localeCompare(b.name) : 1 : second === null ? -1 : (sort === 'loss' ? first - second : second - first) || a.name.localeCompare(b.name);
  });
  const exportsReady = !!data && valid && !report.isError && !report.isFetching;
  const csvHeader = () => historyView ? [['Report', 'All history, all events and sources'], ['Revenue and HPP basis', 'Verified payments only; menu includes add-ons'], []] : [['Report period (WIB)', `${scope?.from} to ${scope?.to}`], ['Order scope', `${orderScopes[mode]} · ${projection ? 'projection by order date' : 'by pickup date'}`], ['Order source', source === 'All' ? 'All sources' : sourceLabel(source)], ['HPP basis', 'Latest saved Master HPP'], ['Event', event ? eventName(event) : 'All events'], ['Expense coverage', quality?.expensesConfirmed ? 'Reviewed' : 'Not reviewed'], ['Undated pickups', quality?.undated ?? 0], ['Unreconciled paid cancellations', quality?.paidCancellations ?? 0], []];
  const csvValue = (x: number | null) => x ?? 'Incomplete';
  async function exportOrderDetails() {
    if (!exportsReady || exportingDetails) return;
    setExportingDetails(true);
    setDetailsError('');
    setNotice('');
    try {
      const details = await api<OrderDetail[]>(historyView ? `${endpoint}/history/order-details` : `${endpoint}/order-details?${reportParams}`);
      exportCsv(historyView ? 'order-details-all-history' : `order-details-${mode}-${scope!.from}-to-${scope!.to}`, [
        ['Order number', 'Order ID', 'Customer', 'Order date (WIB)', 'Sale date (WIB)', 'Payment', 'Activity', 'Menu', 'Qty', 'Add-ons (per menu)', 'Menu unit price (IDR)', 'Menu sales (IDR)', 'Add-on sales (IDR)', 'Gross sales (IDR)', 'Discount (IDR)', 'Refund (IDR)', 'Sales reduction (IDR)', 'Net sales (IDR)', 'HPP (IDR)', 'Gross profit (IDR)'],
        ...details.map(x => [x.orderNumber ?? x.orderId, x.orderId, x.customerName, x.orderDay, x.saleDay, x.payment, x.activity, x.menu, x.quantity,
          x.addons?.map(a => `${a.name} × ${a.unitsPerMenu}${a.unitPrice === null ? '' : ` @ ${a.unitPrice} IDR`}`).join('; ') ?? '',
          x.menuUnitPrice ?? '', x.menuSales ?? '', x.addonSales ?? '', x.gross, x.discount, x.refund, x.salesReduction, x.netRevenue, x.hpp ?? '', x.grossProfit ?? '']),
      ]);
      setNotice(details.length ? 'Order details CSV generated.' : 'No orders match these filters. The CSV contains headers only.');
    } catch (error) {
      setDetailsError(error instanceof Error ? error.message : 'Could not export order details. Try again.');
    } finally {
      setExportingDetails(false);
    }
  }
  async function save(path: string, method: string, body: unknown) {
    await api(endpoint + path, method, body);
    await Promise.all([client.invalidateQueries({ queryKey: ['finance'] }), client.invalidateQueries({ queryKey: ['finance-settings'] })]);
    setNotice('Financial record saved.');
  }
  function profitability() {
    const title = 'Profitability Breakdown';
    const rows = ranked();
    const byId = new Map(rows.map(x => [x.key, x]));
    return <section className={s.panel}>
      <div className={s.sectionHead}><h2>{title}</h2><button type="button" disabled={!exportsReady} onClick={() => exportCsv('profitability', [...csvHeader(), ['Item filter', itemKind], rowFields, ...rows.map(x => [x.name, x.units, x.revenueIncomplete ? '' : x.netRevenue, csvValue(x.hpp), x.grossProfit ?? '', x.margin ?? ''])])}>Export CSV</button></div>
      <div className={s.actions}><label>Items<select value={itemKind} onChange={e => setItemKind(e.target.value)}><option>All items</option><option value="Product">Products</option><option value="Add-on">Add-ons</option></select></label><label>Sort profitability<select value={sort} onChange={e => setSort(e.target.value)}><option value="profit">Highest profit</option><option value="loss">Lowest profit</option><option value="sales">Highest sales</option><option value="margin">Highest gross margin</option></select></label></div>
      <Ledger title={title} rows={rows.map(x => ({ id: x.key }))} headers={rowFields} render={id => { const x = byId.get(id)!; return <><th scope="row">{x.name}<small>{x.kind}</small></th><td>{integer.format(x.units)}</td><td>{rp(x.revenueIncomplete ? null : x.netRevenue)}</td><td>{rp(x.hpp)}</td><td className={(x.grossProfit ?? 0) < 0 ? s.loss : undefined}>{rp(x.grossProfit)}</td><td>{percent(x.margin)}</td></>; }} />
    </section>;
  }
  function menuReport(report: Statement) {
    const headers = ['Menu', 'Qty ordered', 'Qty paid', 'Paid net revenue (IDR)', 'HPP (IDR)', 'Gross profit (IDR)'];
    const rows = report.rows.toSorted((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));
    return <section className={s.panel}>
      <div className={s.sectionHead}><h2>Profit by menu</h2><button type="button" disabled={!exportsReady} onClick={() => exportCsv('profit-by-menu', [headers, ...rows.map(x => [x.name, x.ordered, x.paid, x.revenue, x.hpp ?? '', x.grossProfit ?? ''])])}>Export CSV</button></div>
      <p>Each menu includes its add-ons. Select a menu to check its orders and quantities.</p>
      <Ledger title="Profit by menu" headers={headers} rows={rows} render={id => {
        const x = rows.find(row => row.id === id)!;
        return <><th scope="row"><button className={s.menuLink} type="button" onClick={() => setMenu(x)}>{x.name}</button></th><td>{x.ordered}</td><td>{x.paid}</td><td>{rp(x.revenue)}</td><td>{rp(x.hpp)}</td><td>{rp(x.grossProfit)}</td></>;
      }} />
      {!!quality?.unresolvedComponents.length && <div><h3>Missing costs</h3>{quality.unresolvedComponents.map(part => {
        const target = configured?.targets.find(item => item.key === part.key);
        return <div className={s.actions} key={part.key}>{target?.name ?? part.name}{target && <button type="button" onClick={() => setCostEditor(target)}>Set HPP for {target.name}</button>}</div>;
      })}</div>}
    </section>;
  }
  function exportSummary() {
    if (!exportsReady || !orders || !overview) return;
    const adjustments = statement
      ? [['Discounts', statement.discounts], ['Refunds', statement.refunds], ['Other sales reductions', statement.reductions]]
      : [['Discounts', overview.discounts], ['Sales reductions', overview.adjustments], ['Tax collected', overview.tax], ['Packaging charges', overview.packaging], ['Delivery charges', overview.delivery], ['Known HPP', overview.knownHpp]];
    exportCsv('financial-summary', [...csvHeader(), ['Order count', orders.total], ['Paid orders', orders.paid], ['Unpaid or unverified orders', orders.pending], ['Paid net merchandise (IDR)', orders.paidRevenue], ['Unpaid or unverified net merchandise (IDR)', orders.pendingRevenue], [], ['Metric', 'Value (IDR, except margin)'], ...headline.map(x => [x.label, csvValue(x.value)]), ...adjustments]);
  }
  return <article className={s.finance}>
    <header className={s.sectionHead}><div><h1>Financial Analytics</h1><p>{historyView ? 'Revenue, costs, and profit from verified payments across all events.' : 'Financial report for the selected period.'}</p></div><div className={s.actions}><button type="button" onClick={() => { void report.refetch(); void settings.refetch(); }} disabled={!valid || report.isFetching}>Refresh</button><button type="button" className={s.primary} disabled={!exportsReady} onClick={exportSummary}>Export summary</button></div></header>
    <details className={s.panel} open={!historyView || undefined}><summary>{historyView ? 'All history · All events and sources' : 'Report filters'}</summary><div className={`${s.actions} ${s.filters}`}>
      <label>Reporting period<select value={range} onChange={e => update('finRange', e.target.value)}><option value="history">All history</option><option value="today">Today</option><option value="week">Last 7 days</option><option value="month">Last 30 days</option><option value="custom">Custom range</option></select></label>
      {!historyView && <>
      <label>Order scope<select value={mode} onChange={e => update('finMode', e.target.value === 'all' ? '' : e.target.value)}>{Object.entries(orderScopes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      {range === 'custom' && <><label>Start date<input type="date" value={from} onChange={e => update('finFrom', e.target.value)} /></label><label>End date<input type="date" value={to} onChange={e => update('finTo', e.target.value)} /></label></>}
      <label>Bazaar event<select value={event} onChange={e => update('finEvent', e.target.value)}><option value="">All events</option><option value="unassigned">Unassigned</option><EventOptions events={configured?.events ?? []} /></select></label>
      <label>Order source<select value={source} onChange={e => update('source', e.target.value)}>{sources.map(x => <option key={x} value={x}>{x === 'All' ? 'All sources' : sourceLabel(x)}</option>)}</select></label>
      {scope && <p>{scope.from} to {scope.to} · WIB</p>}
      </>}
    </div></details>
    {!valid && <p role="status" className={s.help}>Choose valid dates covering at most 367 days.</p>}
    <div className={s.actions}>
      <button type="button" onClick={() => void exportOrderDetails()} disabled={!exportsReady || exportingDetails}>{exportingDetails ? 'Exporting order details…' : 'Export Order Details CSV'}</button>
      <p className={s.help}>One row per menu and add-on combination, using the current report filters.</p>
    </div>
    {detailsError && <p role="alert" className={s.error}>{detailsError}</p>}
    {valid && report.isPending && <p role="status" className={s.help}>Loading financial report…</p>}
    {report.isError && <p role="alert" className={s.error}>{report.error.message} Select Refresh to try again.</p>}
    {settings.isError && <p role="alert" className={s.error}>Could not load financial settings. <button type="button" onClick={() => void settings.refetch()}>Retry settings</button></p>}
    {quality && overview && orders && <>
      {!historyView && <div className={s.coverage} aria-label="Financial data coverage">
        <p><strong>{overview.hpp === null ? 'HPP incomplete' : 'HPP complete'}</strong> · Uses latest Master HPP{projection && ' · Includes projected sales'} · <a href="#master-hpp">Manage HPP</a></p>
        <details><summary>Reporting details</summary>
        <ul>
          <li>{scopeDescriptions[mode]}{!projection && !orders.total && <> <Link href="/orders?status=Ready&payment=Paid">View paid orders ready for pickup</Link>.</>}</li>
          <li>{quality.expensesConfirmed ? 'Expense records reviewed for this period.' : 'Expense coverage has not been confirmed. Net profit reflects recorded expenses only.'}</li>
          {(mode !== 'all' || source !== 'All') && <li>Operating expenses cover all order statuses and sources for the selected dates and event. Don’t add net profit across filters.</li>}
          {!projection && !!quality.undated && <li>{quality.undated} legacy paid pickups before the period end have no verified pickup date and are excluded.</li>}
          {!!quality.paidCancellations && <li>{quality.paidCancellations} paid cancellations still need refund reconciliation. They are not sales.</li>}
          {!projection && !!quality.awaitingPickup && <li>{quality.awaitingPickup} paid orders before the period end are currently awaiting pickup and are not sales.</li>}
          {!!quality.legacyLines && <li>{quality.legacyLines} lines have no verified price split. The table includes their known quantities and HPP. Unsplittable revenue is shown below.</li>}
          {!!quality.unresolvedComponents.length && <li>{quality.unresolvedComponents.length} selected items have no applicable HPP. Check Master HPP below.</li>}
        </ul>
        {!!data?.rows.some(row => row.kind === 'Unallocated') && <Ledger title="Unmatched historical sales" rows={data.rows.filter(row => row.kind === 'Unallocated').map(row => ({ id: row.key }))} headers={['Item', 'Unallocated net revenue (IDR)']} render={id => { const row = data.rows.find(x => x.key === id)!; return <><th scope="row">{row.name}</th><td>{rp(row.netRevenue)}</td></>; }} />}
        </details>
      </div>}
      <section aria-labelledby="financial-overview"><h2 id="financial-overview">Financial Overview</h2>
        <p className={s.help}><strong>{integer.format(orders.total)} {historyView || projection ? 'orders' : 'paid pickups'}</strong>{(historyView || projection) && <> · {integer.format(orders.paid)} paid ({rp(orders.paidRevenue)}) · {integer.format(orders.pending)} unpaid or unverified ({rp(orders.pendingRevenue)} projected)</>}</p>
        <dl className={s.metrics}>{headline.map(x => <div key={x.label} className={x.label.endsWith('Net Profit') ? s.focusMetric : undefined}><dt>{x.label}</dt><dd className={(x.value ?? 0) < 0 ? s.loss : undefined}>{x.ratio ? percent(x.value) : rp(x.value)}</dd>{x.label.includes('Net Profit') && x.value !== null && !quality.expensesConfirmed && <small>Based on recorded expenses</small>}</div>)}</dl>
        {statement ? <p className={s.help}>Paid merchandise only, after discounts {rp(statement.discounts)}, refunds {rp(statement.refunds)}, and other reductions {rp(statement.reductions)}. Net profit deducts recorded operating expenses.</p> : <p className={s.help}>Discounts {rp(overview.discounts)} · Sales reductions {rp(overview.adjustments)} · Packaging {rp(overview.packaging)} · Tax {rp(overview.tax)} · Delivery {rp(overview.delivery)}. Packaging, tax and delivery are tracked separately from merchandise revenue.</p>}
      </section>
      {statement ? menuReport(statement) : profitability()}
    </>}
    {configured && <>
      <MasterHpp settings={configured} save={save} editing={costEditor} setEditing={setCostEditor} />
      <section className={s.panel}><div className={s.sectionHead}><h2>Operating Expenses</h2><div className={s.actions}><button type="button" onClick={() => setEditor({ kind: 'expense' })}>Add expense</button><button type="button" disabled={!exportsReady} onClick={() => exportCsv('expenses', [...csvHeader(), ['Category filter', category || 'All'], ['Displayed expense total (IDR)', expenses.reduce((sum, x) => sum + x.amount, 0)], [], ['Date', 'Category', 'Description', 'Amount (IDR)', 'Event', 'Notes'], ...expenses.map(x => [x.day, x.category, x.description, x.amount, eventName(x.eventId), x.notes])])}>Export CSV</button><button type="button" disabled={!exportsReady || !scope || scope.to >= day()} onClick={() => setEditor({ kind: 'review' })}>Confirm coverage</button></div></div>
        <div className={s.actions}><label>Expense category<select value={category} onChange={e => setCategory(e.target.value)}><option value="">All categories</option>{categories.map(x => <option key={x}>{x}</option>)}</select></label><p>{data ? `Filtered total: ${rp(expenses.reduce((sum, x) => sum + x.amount, 0))}` : 'No report loaded'}</p></div>
        <Ledger title="Operating expenses" rows={expenses} headers={['Date and description', 'Category', 'Event', 'Amount', 'Actions']} render={id => { const x = expenses.find(row => row.id === id)!; return <><th scope="row">{x.description}<small>{x.day}{x.notes ? ` · ${x.notes}` : ''}</small></th><td>{x.category}</td><td>{eventName(x.eventId)}</td><td>{rp(x.amount)}</td><td><div className={s.actions}><button type="button" aria-label={`Edit ${x.description}`} onClick={() => setEditor({ kind: 'expense', item: x })}>Edit</button><button type="button" aria-label={`Delete ${x.description}`} onClick={() => setEditor({ kind: 'delete', item: x })}>Delete</button></div></td></>; }} />
      </section>
      <details className={s.panel}><summary>Advanced financial controls</summary><div className={s.actions}><button type="button" onClick={() => setEditor({ kind: 'event' })}>Add event</button><button type="button" onClick={() => setEditor({ kind: 'adjustment' })}>Record adjustment</button><button type="button" onClick={() => setEditor({ kind: 'reconcile' })}>Reconcile order</button></div>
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
      </details>
    </>}
    {data && !historyView && <section aria-labelledby="financial-trends"><h2 id="financial-trends">Financial Trends</h2><Trend points={data.trend} /></section>}
    {historyView && menu && <Modal wide title={`Orders for ${menu.name}`} onClose={() => setMenu(null)} cancelLabel="Close">
      <p>{menu.ordered} units ordered · {menu.paid} paid · {rp(menu.pendingRevenue)} projected from unpaid or unverified orders.</p>
      {menuDetails.isPending && <p role="status">Loading orders…</p>}
      {menuDetails.isError && <p role="alert">Could not load orders. <button type="button" onClick={() => void menuDetails.refetch()}>Retry</button></p>}
      {menuDetails.data && <div className={s.finance}><Ledger title="Menu order details" headers={['Order / variant', 'Order date (WIB)', 'Qty', 'Payment', 'Pickup status', 'Net sales (IDR)']} rows={menuDetails.data.map((_, i) => ({ id: String(i) }))} render={id => {
        const line = menuDetails.data[Number(id)];
        return <><th scope="row"><Link href={`/orders/${encodeURIComponent(line.orderId)}`}>{line.orderNumber}</Link><small>{line.variant}</small>{line.addons?.length && line.menuUnitPrice === null ? <small>Recorded price includes add-ons.</small> : null}</th><td>{line.orderDay}</td><td>{line.quantity}</td><td>{line.verified ? 'Paid' : 'Unpaid or unverified'}</td><td>{line.status === 'Completed' ? 'Picked up' : line.status === 'Ready' ? 'Ready for pickup' : line.status}</td><td>{rp(line.netRevenue)}{!line.verified && <small>Projected</small>}</td></>;
      }} /></div>}
    </Modal>}
    {actionError && <p role="alert" className={s.error}>{actionError}</p>}
    <p role="status" className="sr-only">{notice}</p>
    {editor && configured && <EditorDialog editor={editor} settings={configured} close={() => setEditor(null)} save={save} scope={scope ?? {}} />}
  </article>;
}
