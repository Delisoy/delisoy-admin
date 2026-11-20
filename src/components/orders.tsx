'use client';

import { ArrowLeft, ArrowRight, ChevronDown, ClipboardCheck, ClipboardList, CookingPot, PackageCheck, Search } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { advanceOrders, defaultOrderFilters, eligibleStage, filterOrders, matchesView, orderListHref, orderViews, pageSize, parsePage, paymentState, readOrderFilters, sortOrders, type BulkIssue, type FulfillmentStatus, type OrderFilters, type OrderView } from '@/lib/orders';
import { fetchOrder } from '@/lib/store';
import { costs, money, nextStatus, sourceLabel, statusLabel, type Order, type Workspace } from '@/lib/workspace';
import { Modal } from './modal';
import styles from './orders.module.css';

const stageLabel = (stage: OrderView) => stage === 'All' ? 'All orders' : stage === 'Active' ? 'Active queue' : statusLabel(stage);
const overview = [
  { stage: 'AwaitingVerification', icon: ClipboardCheck },
  { stage: 'Confirmed', icon: ClipboardList },
  { stage: 'Preparing', icon: CookingPot },
  { stage: 'Ready', icon: PackageCheck },
] as const;
const filterOptions = {
  source: { label: 'Order source', options: { All: 'Any', Preorder: 'Preorder', App_Onsite: 'App onsite', Cashier: 'Walk-in' } },
  payment: { label: 'Payment status', options: { All: 'Any', Check: 'Check proof', Unpaid: 'Unpaid', Paid: 'Paid' } },
  method: { label: 'Paid method', options: { All: 'Any', Cash: 'Cash', QRIS: 'QRIS' } },
} as const;
const orderDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' });
const orderTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Jakarta' });
const orderName = (order: Order) => order.queue ?? order.id;

export function OrdersLoading() {
  return <div className={styles.panel} aria-busy="true">
    <p role="status" className="px-4 py-3 text-sm text-muted">Loading orders…</p>
    <div aria-hidden="true" className="grid gap-2 px-4 pb-4">
      {Array.from({ length: 4 }, (_, i) => <div key={i} className="h-11 rounded bg-soft" />)}
    </div>
  </div>;
}

type Selection = { scope: string; stage: FulfillmentStatus | null; ids: string[] };

export function Orders({ orders }: { orders: Order[] }) {
  const params = useSearchParams();
  const client = useQueryClient();
  const filters = useMemo(() => readOrderFilters(params), [params]);
  const matching = useMemo(() => filterOrders(orders, filters).sort(sortOrders), [orders, filters]);
  const counts = Object.fromEntries(orderViews.map(view => [view, matching.filter(order => matchesView(order, view)).length])) as Record<OrderView, number>;
  const filtered = matching.filter(order => matchesView(order, filters.status));
  const lastPage = Math.max(1, Math.ceil(filtered.length / pageSize));
  const requestedPage = parsePage(params.get('page') ?? '') ?? 1;
  const page = Math.min(requestedPage, lastPage);
  const offset = (page - 1) * pageSize;
  const rows = filtered.slice(offset, offset + pageSize);
  const scope = orderListHref(filters, page);
  const rawPage = params.get('page');
  useEffect(() => {
    if (rawPage === null || rawPage === String(page)) return;
    window.history.replaceState(null, '', scope);
  }, [rawPage, page, scope]);
  const [selection, setSelection] = useState<Selection>({ scope, stage: null, ids: [] });
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [feedback, setFeedback] = useState<{ count: number; target: string; issues: BulkIssue[] }>();
  const lock = useRef(false);
  const results = useRef<HTMLElement>(null);
  const requested = selection.scope === scope ? selection.ids : [];
  const selected = rows.filter(row => requested.includes(row.id) && eligibleStage(row) === selection.stage);
  const stage = selected.length ? selection.stage : null;
  // Drop off-page or newly ineligible selections immediately, including changes from polling or browser history.
  if (selection.scope !== scope || selected.length !== requested.length) {
    setSelection({ scope, stage, ids: selected.map(row => row.id) });
  }
  const eligibleRows = rows.filter(row => eligibleStage(row) !== null);
  const selectableStage = stage ?? (eligibleRows.every(row => eligibleStage(row) === eligibleStage(eligibleRows[0])) && eligibleRows.length ? eligibleStage(eligibleRows[0]) : null);
  const pageEligible = selectableStage ? eligibleRows.filter(row => eligibleStage(row) === selectableStage) : [];
  const target = stage && nextStatus(stage);
  const hasFilters = orderListHref(filters) !== '/orders';

  function navigate(href: string, mode: 'pushState' | 'replaceState' = 'pushState') {
    if (lock.current || href === window.location.pathname + window.location.search) return;
    setSelection({ scope: href, stage: null, ids: [] });
    setFeedback(undefined);
    window.history[mode](null, '', href);
  }

  function changeFilter<K extends keyof OrderFilters>(key: K, value: OrderFilters[K]) {
    navigate(orderListHref({ ...filters, [key]: value }), key === 'q' ? 'replaceState' : 'pushState');
  }

  function go(pageNumber: number) {
    if (pageNumber === page) return;
    navigate(orderListHref(filters, pageNumber));
    results.current?.focus();
  }

  async function submit() {
    if (lock.current || !stage || !target || !selected.length) return;
    lock.current = true;
    setSaving(true);
    setFeedback(undefined);
    try {
      const { updated, issues } = await advanceOrders(selected, stage,
        id => fetchOrder(`/admin/orders/${encodeURIComponent(id)}`),
        (id, status) => fetchOrder(`/admin/orders/${encodeURIComponent(id)}/status`, 'PATCH', { status }),
      );
      const saved = new Map(updated.map(order => [order.id, order]));
      await client.cancelQueries({ queryKey: ['workspace'] });
      client.setQueryData<Workspace>(['workspace'], current => current && ({
        ...current, orders: current.orders.map(order => saved.get(order.id) ?? order),
      }));
      await Promise.all(selected.map(async order => {
        const queryKey = ['admin-order', order.id];
        await client.cancelQueries({ queryKey, exact: true });
        const savedOrder = saved.get(order.id);
        if (savedOrder) client.setQueryData(queryKey, savedOrder);
        void client.invalidateQueries({ queryKey, exact: true });
      }));
      setSelection({ scope, stage: null, ids: [] });
      setFeedback({ count: updated.length, target: statusLabel(target), issues });
      await client.invalidateQueries({ queryKey: ['workspace'] });
    } finally {
      setConfirming(false);
      lock.current = false;
      setSaving(false);
      requestAnimationFrame(() => results.current?.focus());
    }
  }

  return <div className={styles.dashboard}>
    <nav aria-label="Operational overview" className={styles.overview}>
      {overview.map(({ stage, icon: Icon }) => <button key={stage} type="button" disabled={saving} aria-pressed={filters.status === stage} onClick={() => changeFilter('status', stage)}>
        <Icon size={17} aria-hidden="true" />
        <span>{stageLabel(stage)}</span><strong>{counts[stage]}</strong>
      </button>)}
    </nav>

    <section className={styles.panel} ref={results} tabIndex={-1} aria-labelledby="order-results">
      <h2 id="order-results" className="sr-only">{stageLabel(filters.status)} results</h2>
      <div className={styles.viewBar}>
        <nav aria-label="Order status" className={styles.tabs}>
          {orderViews.map(view => <button type="button" key={view} aria-pressed={filters.status === view} disabled={saving} onClick={() => changeFilter('status', view)}>
            {stageLabel(view)} <span>{counts[view]}</span>
          </button>)}
        </nav>
        <label className={styles.mobileView}>
          <span>Order status</span>
          <select name="status" disabled={saving} value={filters.status} onChange={event => changeFilter('status', event.target.value as OrderView)}>
            {orderViews.map(view => <option key={view} value={view}>{stageLabel(view)} ({counts[view]})</option>)}
          </select>
        </label>
      </div>

      <div className={styles.filters}>
        <label className={styles.search}><span>Search orders</span><span className={styles.searchBox}>
          <Search size={16} aria-hidden="true" />
          <input type="search" name="q" autoComplete="off" value={filters.q} placeholder="Order ID, name, or phone…" disabled={saving} onChange={event => changeFilter('q', event.target.value)} />
        </span></label>
        {(Object.keys(filterOptions) as (keyof typeof filterOptions)[]).map(key => <label key={key}>
          <span>{filterOptions[key].label}</span>
          <select name={key} value={filters[key]} disabled={saving} onChange={event => changeFilter(key, event.target.value as OrderFilters[typeof key])}>
            {Object.entries(filterOptions[key].options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>)}
        {hasFilters && <button type="button" className={styles.clear} disabled={saving} onClick={() => navigate(orderListHref(defaultOrderFilters))}>Clear filters</button>}
      </div>

      {filters.status === 'AwaitingVerification' && <p className={styles.reviewNote}>Open an order to review its proof and match the transaction in the QRIS merchant app. An upload does not confirm payment.</p>}
      <div className="sr-only" role="status">{feedback ? `${feedback.count} ${feedback.count === 1 ? 'order' : 'orders'} updated.` : ''}</div>
      {feedback && <div className={styles.feedback}>
        <p className="font-semibold">{feedback.count > 0 ? `${feedback.count} ${feedback.count === 1 ? 'order' : 'orders'} marked ${feedback.target.toLowerCase()}.` : 'No order updates confirmed.'}</p>
        {feedback.issues.length > 0 && <div role="alert" className="text-error">
          <p>{feedback.issues.length} {feedback.issues.length === 1 ? 'order was' : 'orders were'} not confirmed. Check the latest status before retrying.</p>
          <ul className="mt-1 list-disc pl-5">{feedback.issues.map(issue => <li key={issue.order}><strong>{issue.order}:</strong> {issue.detail}</li>)}</ul>
        </div>}
        <button type="button" className={styles.clear} onClick={() => setFeedback(undefined)}>Dismiss result</button>
      </div>}

      {target && <div className={styles.bulk}>
        <p role="status"><strong>{selected.length} selected</strong><span> on this page</span></p>
        <div>
          <button type="button" className={styles.clear} disabled={saving} onClick={() => { setSelection({ scope, stage: null, ids: [] }); results.current?.focus(); }}>Clear selection</button>
          <button type="button" className={styles.primary} disabled={saving} onClick={() => target === 'Completed' ? setConfirming(true) : void submit()}>{saving ? 'Updating…' : `Mark as ${statusLabel(target).toLowerCase()}`}</button>
        </div>
      </div>}

      {rows.length ? <table role="table" className={styles.table} aria-busy={saving}>
        <caption className="sr-only">Orders, preparation instructions, and payment states</caption>
        <thead role="rowgroup"><tr role="row">
          <th role="columnheader" scope="col" className={styles.pick}>
            {pageEligible.length > 0 ? <Checkbox label={`Select all eligible ${statusLabel(selectableStage!).toLowerCase()} orders on this page`} checked={selected.length === pageEligible.length}
              mixed={selected.length > 0 && selected.length < pageEligible.length} disabled={saving}
              onChange={checked => setSelection({ scope, stage: checked ? selectableStage : null, ids: checked ? pageEligible.map(row => row.id) : [] })} /> : <span className="sr-only">Selection</span>}
            {pageEligible.length > 0 && <span aria-hidden="true" className={styles.mobileSelectLabel}>Select eligible on this page</span>}
          </th>
          <th role="columnheader" scope="col" className={styles.identity}>Order</th><th role="columnheader" scope="col" className={styles.customer}>Customer</th><th role="columnheader" scope="col" className={styles.placedAt}>Date &amp; Time</th><th role="columnheader" scope="col" className={styles.source}>Source</th><th role="columnheader" scope="col" className={styles.items}>Order Items</th>
          <th role="columnheader" scope="col" className={styles.fulfillment}>Fulfillment</th><th role="columnheader" scope="col" className={styles.payment}>Payment</th><th role="columnheader" scope="col" className={styles.total}>Total</th><th role="columnheader" scope="col" className={styles.action}>Action</th>
        </tr></thead>
        <tbody role="rowgroup">
          {rows.map(order => {
            const rowStage = eligibleStage(order);
            const isSelected = selected.some(row => row.id === order.id);
            const state = paymentState(order);
            const review = order.payment === 'Unpaid' && order.status !== 'Cancelled';
            const query = scope.split('?')[1];
            const placedAt = new Date(order.date);
            return <tr role="row" key={order.id} data-selected={isSelected || undefined}>
              <td role="cell" className={styles.pick}>
                {rowStage && (!stage || stage === rowStage) && <Checkbox label={`Select order ${orderName(order)}`} checked={isSelected} disabled={saving} onChange={checked => {
                  setSelection({ scope, stage: rowStage, ids: checked ? [...selected.map(row => row.id), order.id] : selected.filter(row => row.id !== order.id).map(row => row.id) });
                }} />}
              </td>
              <th role="rowheader" scope="row" className={styles.identity} translate="no"><strong>{orderName(order)}</strong>{order.queue && <small title={order.id}>{order.id}</small>}</th>
              <td role="cell" className={styles.customer}><strong>{order.name}</strong><small className={styles.inlineSource}>{sourceLabel(order.source)}</small></td>
              <td role="cell" className={styles.placedAt}><time dateTime={order.date}><span>{orderDate.format(placedAt)} </span><span>{orderTime.format(placedAt)} WIB</span></time></td>
              <td role="cell" className={styles.source}>{sourceLabel(order.source)}</td>
              <td role="cell" className={styles.items}><OrderItems order={order} /></td>
              <td role="cell" className={styles.fulfillment}><span data-stage={order.status}>{statusLabel(order.status)}</span></td>
              <td role="cell" className={styles.payment} data-payment={state}><strong>{state === 'Check' ? 'Check proof' : state}</strong>{state === 'Paid' ? <small>{order.method}</small> : state === 'Unpaid' && order.paymentNote ? <small>Proof rejected</small> : null}</td>
              <td role="cell" className={styles.total}>{money(costs(order.items, order.costs).total)}</td>
              <td role="cell" className={styles.action}><Link className={review ? styles.review : undefined} href={`/orders/${encodeURIComponent(order.id)}${query ? `?${query}` : ''}`} aria-label={`${review ? 'Review payment' : 'View details'} for ${orderName(order)}`}>{review ? 'Review payment' : 'View details'}</Link></td>
            </tr>;
          })}
        </tbody>
      </table> : <div className={styles.empty}>
        <p className="font-semibold">{hasFilters ? 'No orders match this view' : 'No active orders'}</p>
        <p>{hasFilters ? 'Try a different order status or adjust your filters.' : 'New orders will appear in the active queue.'}</p>
      </div>}

      <Pagination key={`${scope}:${lastPage}`} page={page} lastPage={lastPage} count={filtered.length} offset={offset} busy={saving} go={go} />
    </section>
    {confirming && <Modal title="Confirm pickup" busy={saving} onClose={() => setConfirming(false)}>
      <p className="text-sm text-muted">Check each order number and all items at handover before marking these orders picked up.</p>
      <ul className="my-4 divide-y divide-border border-y border-border" aria-label="Orders to hand over">
        {selected.map(order => <li key={order.id} className="flex flex-wrap justify-between gap-x-3 py-2 text-sm"><span><strong>{orderName(order)}</strong> · {order.name}</span><span>{order.items.reduce((sum, item) => sum + item.quantity, 0)} items</span></li>)}
      </ul>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={styles.control} disabled={saving} onClick={() => setConfirming(false)}>Back</button>
        <button type="button" className={styles.primary} disabled={saving || !selected.length} onClick={() => void submit()}>{saving ? 'Updating…' : `Confirm pickup (${selected.length})`}</button>
      </div>
    </Modal>}
  </div>;
}

function OrderItems({ order }: { order: Order }) {
  const [expanded, setExpanded] = useState(false);
  const extraId = useId();
  const preview = order.items.slice(0, 2);
  const extra = order.items.slice(2);
  const itemLine = (item: Order['items'][number]) => <li className={styles.itemLine} key={item.id}>
    <span className={styles.itemQuantity}>{item.quantity}×</span>
    <div>
      <strong>{item.name}</strong>
      {item.summary.trim() && <p>{item.summary}</p>}
    </div>
  </li>;

  return <div className={styles.itemSummary}>
    <span aria-hidden="true" className={styles.itemLabel}>Order Items</span>
    <ul aria-label={`Items for order ${orderName(order)}`}>{preview.map(itemLine)}</ul>
    {extra.length > 0 && <>
      <ul id={extraId} hidden={!expanded} aria-label={`Additional items for order ${orderName(order)}`}>{extra.map(itemLine)}</ul>
      <button className={styles.itemToggle} type="button" aria-expanded={expanded} aria-controls={extraId} onClick={() => setExpanded(!expanded)}>
        <ChevronDown size={15} aria-hidden="true" />
        {expanded ? 'Show fewer items' : `Show all items (${order.items.length})`}
        <span className="sr-only"> for order {orderName(order)}</span>
      </button>
    </>}
    {order.note.trim() && <p className={styles.itemNote}><strong>Order note:</strong> {order.note}</p>}
  </div>;
}

function Checkbox({ label, checked, mixed = false, disabled, onChange }: { label: string; checked: boolean; mixed?: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  return <label className={styles.checkbox}>
    <input type="checkbox" aria-label={label} checked={checked} disabled={disabled} ref={node => { if (node) node.indeterminate = mixed; }} onChange={event => onChange(event.target.checked)} />
  </label>;
}

function Pagination({ page, lastPage, count, offset, busy, go }: { page: number; lastPage: number; count: number; offset: number; busy: boolean; go: (page: number) => void }) {
  const [input, setInput] = useState(String(page));
  const [error, setError] = useState(false);
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const numbers = [...new Set([1, page - 1, page, page + 1, lastPage])].filter(n => n > 0 && n <= lastPage).sort((a, b) => a - b);
  return <div className={styles.footer}>
    <p role="status" className={styles.range}>Showing <strong>{count ? offset + 1 : 0}{count ? `–${Math.min(offset + pageSize, count)}` : ''}</strong> of <strong>{count}</strong> {count === 1 ? 'order' : 'orders'}</p>
    <nav aria-label="Order pages" className={styles.pagination}>
      <button type="button" className={styles.control} disabled={busy || page <= 1} onClick={() => go(page - 1)}><ArrowLeft size={15} aria-hidden="true" /><span>Previous</span></button>
      {numbers.map((number, index) => <span className={styles.pageNumber} key={number}>
        {index > 0 && number - numbers[index - 1] > 1 && <span aria-hidden="true">…</span>}
        <button type="button" className={styles.control} aria-label={`Page ${number}`} aria-current={page === number ? 'page' : undefined} disabled={busy || count === 0} onClick={() => go(number)}>{number}</button>
      </span>)}
      <button type="button" className={styles.control} disabled={busy || page >= lastPage} onClick={() => go(page + 1)}><span>Next</span><ArrowRight size={15} aria-hidden="true" /></button>
    </nav>
    <form className={styles.jump} onSubmit={event => {
      event.preventDefault();
      const number = parsePage(input.trim());
      if (number === null || number > lastPage) { setError(true); field.current?.focus(); return; }
      setError(false);
      setInput(String(number));
      go(number);
    }}>
      <label htmlFor={id}>Go to page</label>
      <input id={id} ref={field} name="page" autoComplete="off" inputMode="numeric" value={input} disabled={busy || lastPage < 2} aria-invalid={error} aria-describedby={error ? `${id}-error` : undefined} onChange={event => { setInput(event.target.value); setError(false); }} />
      <button type="submit" className={styles.control} disabled={busy || lastPage < 2}>Go</button>
      {error && <p id={`${id}-error`} role="alert">Enter a page from 1 to {lastPage}.</p>}
    </form>
  </div>;
}
