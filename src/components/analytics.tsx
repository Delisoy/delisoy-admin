'use client';

import { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowDownToLine, ArrowDown, ArrowUp, ChevronsUpDown, Printer, RefreshCw } from 'lucide-react';
import { analyticsWindow, byDemand, byPrep, csvText, presets, readAnalyticsFilters, sources, summarizeAnalytics, type AnalyticsFilters, type DemandRow } from '@/lib/analytics';
import { money, sourceLabel, type Workspace } from '@/lib/workspace';
import { FinancialAnalytics } from './financial-analytics';
import Link from 'next/link';
import styles from './analytics.module.css';

const number = new Intl.NumberFormat('id-ID');
const n = (value: number) => number.format(value);
const timestamp = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' });
const prepColumns = [
  { key: 'remaining', label: 'Still to prepare' }, { key: 'received', label: 'Received' }, { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready for pickup' }, { key: 'fulfilled', label: 'Picked up' }, { key: 'total', label: 'Total required' },
] as const;

type SortKey = 'name' | 'orderCount' | keyof Pick<DemandRow, (typeof prepColumns)[number]['key'] | 'ordered'> | 'unpaidUnits' | 'revenue';
type Row = DemandRow & { revenue?: number; unit?: string; breakdown?: Map<string, DemandRow & { kind: string; unit: string }> };
type Column = { key: SortKey; label: string };
const salesColumns: Column[] = [{ key: 'orderCount', label: 'Orders' }, { key: 'ordered', label: 'Units ordered' }, { key: 'total', label: 'Paid units' }, { key: 'unpaidUnits', label: 'Unpaid or unverified units' }, { key: 'revenue', label: 'Paid line revenue' }];
const addonColumns: Column[] = [{ key: 'orderCount', label: 'Orders' }, { key: 'ordered', label: 'Portions ordered' }, { key: 'revenue', label: 'Add-on revenue' }];
const fillingColumns: Column[] = [{ key: 'total', label: 'Total ordered' }, { key: 'remaining', label: 'Still to prepare' }];

function display(row: Row, key: SortKey) {
  if (key === 'name') return row.name;
  if (key === 'revenue') return row.revenue === undefined ? 'Not recorded' : money(row.revenue);
  if (key === 'unpaidUnits') return n(row.ordered - row.total);
  return n(row[key]);
}

function DataTable({ name, itemLabel, rows, columns, initialSort, empty, showBreakdown = false }: { name: string; itemLabel: string; rows: Row[]; columns: readonly Column[]; initialSort: SortKey; empty: string; showBreakdown?: boolean }) {
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: initialSort, asc: false });
  const sorted = rows.toSorted((a, b) => {
    const cmp = sort.key === 'name' ? a.name.localeCompare(b.name)
      : sort.key === 'unpaidUnits' ? (a.ordered - a.total) - (b.ordered - b.total) : (a[sort.key] ?? 0) - (b[sort.key] ?? 0);
    return cmp * (sort.asc ? 1 : -1) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  });
  if (!rows.length) return <p className={styles.empty}>{empty}</p>;
  const sortBy = (key: SortKey) => setSort({ key, asc: sort.key === key ? !sort.asc : key === 'name' });
  return <>
    <div className={`${styles.mobileSort} ${styles.screenOnly}`}>
      <label>Sort {name.toLowerCase()}
        <select value={`${sort.key}:${sort.asc}`} onChange={e => {
          const [key, direction] = e.target.value.split(':');
          setSort({ key: key as SortKey, asc: direction === 'true' });
        }}>
          {[{ key: 'name', label: itemLabel }, ...columns.filter(column => column.key !== 'revenue' || rows.some(row => row.revenue !== undefined))].flatMap(column => [false, true].map(asc =>
            <option key={`${column.key}:${asc}`} value={`${column.key}:${asc}`}>{column.label} ({column.key === 'name' ? asc ? 'A to Z' : 'Z to A' : asc ? 'low to high' : 'high to low'})</option>))}
        </select>
      </label>
    </div>
    <table aria-label={name} className={styles.table} role="table">
      <thead role="rowgroup"><tr role="row">{[{ key: 'name', label: itemLabel } as const, ...columns].map(column => {
        const active = column.key === sort.key;
        const Icon = active ? sort.asc ? ArrowUp : ArrowDown : ChevronsUpDown;
        return <th role="columnheader" key={column.key} scope="col" aria-sort={active ? sort.asc ? 'ascending' : 'descending' : undefined} data-key={column.key}>
          {column.key === 'revenue' && rows.every(row => row.revenue === undefined) ? column.label : <>
            <button className={styles.screenOnly} type="button" onClick={() => sortBy(column.key)}>{column.label}<Icon size={13} aria-hidden="true" /></button>
            <span className={styles.printOnly}>{column.label}</span>
          </>}
        </th>;
      })}</tr></thead>
      <tbody role="rowgroup">{sorted.map(row => <tr key={row.id} role="row">
        <th role="rowheader" scope="row">
          {row.name}{row.unit && <span className={styles.unit}>{row.unit}</span>}
          {showBreakdown && !!row.breakdown?.size && <>
            <details className={`${styles.detail} ${styles.screenOnly}`}>
              <summary>Prep breakdown<span className="sr-only"> for {row.name}</span></summary>
              <Breakdown row={row} />
            </details>
            <div className={styles.printOnly}><Breakdown row={row} /></div>
          </>}
        </th>
        {columns.map(({ key, label }) => <td role="cell" data-key={key} key={key}><span className={styles.cellLabel} aria-hidden="true">{label}</span>{display(row, key)}</td>)}
      </tr>)}</tbody>
    </table>
  </>;
}

function Breakdown({ row }: { row: Row }) {
  const entries = [...(row.breakdown?.values() ?? [])].filter(part => part.remaining > 0).sort(byPrep);
  return entries.length ? <ul className={styles.parts}>{entries.map(part => <li key={part.id}><strong>{n(part.remaining)}</strong> {part.unit} · {part.name} <span>({part.kind.toLowerCase()})</span></li>)}</ul> : <p className={styles.unit}>Nothing else to prepare for this product.</p>;
}

const dateLabel = (filters: AnalyticsFilters) => filters.range === 'custom' ? `${filters.from} to ${filters.to}` : presets[filters.range];
const sourceName = (source: AnalyticsFilters['source']) => source === 'All' ? 'All sources' : sourceLabel(source);

type WorkspaceProps = { workspace: Workspace; ready: boolean; error: string; updatedAt: number; refreshing: boolean; refresh: () => void };
const views = [['sales', 'Sales Analytics'], ['prep', 'Preparation Planner'], ['tangyuan', 'Tangyuan Fillings'], ['finance', 'Financial Analytics']] as const;

export function Analytics(props: WorkspaceProps) {
  const params = useSearchParams();
  const view = views.find(([id]) => id === params.get('view'))?.[0] ?? 'prep';
  return <>
    <nav className={`${styles.views} ${styles.screenOnly}`} aria-label="Analytics views">
      {views.map(([id, label]) => {
        const next = new URLSearchParams(params.toString());
        next.set('view', id);
        if (view !== id && (view === 'tangyuan' || id === 'tangyuan')) next.delete('q');
        return <Link href={`/analytics?${next}`} scroll={false} aria-current={view === id ? 'page' : undefined} key={id}>{label}</Link>;
      })}
    </nav>
    {view === 'finance' ? <FinancialAnalytics /> : <OperationalAnalytics {...props} view={view} />}
  </>;
}

function OperationalAnalytics({ workspace, ready, error, updatedAt, refreshing, refresh, view }: WorkspaceProps & { view: 'prep' | 'sales' | 'tangyuan' }) {
  const params = useSearchParams();
  const filters = useMemo(() => readAnalyticsFilters(new URLSearchParams(params.toString())), [params]);
  const { range, from, to, source } = filters;
  const report = useMemo(() => {
    const window = analyticsWindow({ range, from, to });
    return ready && window ? summarizeAnalytics(workspace.orders, workspace.catalog, source, window) : null;
  }, [workspace, ready, range, from, to, source]);
  const [notice, setNotice] = useState('');
  const change = (key: keyof AnalyticsFilters, value: string) => {
    const next = new URLSearchParams(location.search);
    if (value) next.set(key, value);
    else next.delete(key);
    history.replaceState(null, '', `${location.pathname}${next.size ? `?${next}` : ''}`);
    setNotice('');
  };
  const query = filters.q.trim().toLowerCase();
  const matches = ({ name, id }: Row) => `${name} ${id}`.toLowerCase().includes(query);
  const products = report?.products.filter(row => matches(row) || [...row.breakdown.values()].some(matches)) ?? [];
  const addons = report?.addons.filter(matches) ?? [];
  const prepProducts = products.filter(row => row.total > 0 && (matches(row) || [...row.breakdown.values()].some(part => part.total > 0 && matches(part))));
  const prepAddons = addons.filter(row => row.total > 0);
  const isTangyuan = view === 'tangyuan';
  const fillings = report?.tangyuanFillings.filter(matches) ?? [];
  const chart = products.toSorted(byDemand).slice(0, 5);
  const summary = report?.summary;
  const labels = summary ? [
    ['Total orders', n(summary.orders)], ['Product units ordered', n(summary.productUnits)], ['Add-on portions ordered', n(summary.addonUnits)], ['Paid sales revenue', money(summary.revenue)], ['Orders awaiting preparation', n(summary.needsPrep)],
  ] : [];
  const empty = query ? 'No names match this search. Try another product or topping.' : 'No orders match these filters.';
  const stamp = updatedAt ? `${timestamp.format(updatedAt)} WIB` : '';

  function exportReport() {
    if (!report || !summary || error || refreshing) return;
    const prep = prepColumns.map(col => col.label);
    const stageValues = (row: Row) => prepColumns.map(col => row[col.key]);
    const rows: (string | number)[][] = isTangyuan ? [
      ['Tangyuan Fillings'], ['Order dates (WIB)', dateLabel(filters)], ['Order source', sourceName(filters.source)], ['Filling search', filters.q], ['Last updated', stamp], [],
      ['Bowls excluded: missing or incomplete fillings', report.tangyuanMissing], [],
      ['Filling', 'Unit', 'Total ordered', 'Still to prepare'],
      ...fillings.toSorted(byPrep).map(row => [row.name, row.unit, row.total, row.remaining]),
    ] : [
      ['Delisoy Sales & Preparation Analytics'], ['Order dates (WIB)', dateLabel(filters)], ['Order source', sourceName(filters.source)], ['Table search', filters.q], ['Last updated', stamp], [],
      ['Summary metric', 'Value'], ['Total orders', summary.orders], ['Paid orders', summary.paidOrders], ['Product units ordered', summary.productUnits], ['Add-on portions ordered', summary.addonUnits], ['Paid sales revenue (IDR)', summary.revenue], ['Orders awaiting preparation', summary.needsPrep], ['Ready for pickup orders', summary.ready], ['Picked up orders', summary.fulfilled], ['Unpaid orders', summary.unpaid], ['Orders awaiting payment verification', summary.proof], ['Lines with missing customization selections', summary.missingSelections], [],
      ['Product demand', 'Distinct orders', 'Units ordered', 'Paid units', 'Unpaid or unverified units', 'Paid line revenue incl. add-ons before order-level adjustments (IDR)'],
      ...products.toSorted(byDemand).map(row => [row.name, row.orderCount, row.ordered, row.total, row.ordered - row.total, row.revenue]), [],
      ['Add-on demand', 'Distinct orders', 'Portions ordered', 'Add-on revenue (IDR)'],
      ...addons.toSorted(byDemand).map(row => [row.name, row.orderCount, row.ordered, 'Not recorded']), [],
      ['Product preparation', ...prep], ...prepProducts.toSorted(byPrep).map(row => [row.name, ...stageValues(row)]), [],
      ['Add-on preparation', 'Unit', ...prep], ...prepAddons.toSorted(byPrep).map(row => [row.name, row.unit, ...stageValues(row)]), [],
      ['Prep breakdown: product', 'Component', 'Type', 'Unit', 'Still to prepare'],
      ...prepProducts.toSorted(byPrep).flatMap(row => [...row.breakdown.values()].filter(part => part.remaining > 0).sort(byPrep).map(part => [row.name, part.name, part.kind, part.unit, part.remaining])),
    ];
    const url = URL.createObjectURL(new Blob(['\uFEFF', csvText(rows)], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = isTangyuan ? 'delisoy-tangyuan-fillings.csv' : 'delisoy-analytics.csv';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice('Analytics CSV exported.');
  }

  return <div className={styles.report}>
    <header className={styles.header}>
      <div>
        <h1>{isTangyuan ? 'Tangyuan Fillings' : 'Sales & Preparation Analytics'}</h1>
        <p>{isTangyuan ? 'Count the fillings included in Tangyuan Bowl orders. Paid add-ons are not included.' : 'See what to make next, what’s ready for pickup, and what sold.'}</p>
      </div>
      <div className={`${styles.actions} ${styles.screenOnly}`}>
        <button type="button" onClick={() => { setNotice(''); refresh(); }} disabled={refreshing}><RefreshCw size={16} aria-hidden="true" /> {refreshing ? 'Refreshing…' : 'Refresh'}</button>
        <button type="button" onClick={exportReport} disabled={!report || !!error || refreshing}><ArrowDownToLine size={16} aria-hidden="true" /> Export CSV</button>
        {view === 'prep' && <button type="button" onClick={() => window.print()} disabled={!report || !!error || refreshing}><Printer size={16} aria-hidden="true" /> Print prep</button>}
      </div>
    </header>

    <div className={`${styles.toolbar} ${styles.screenOnly}`}>
      <label>Order dates (WIB)<select value={filters.range} onChange={e => change('range', e.target.value)}>{Object.entries(presets).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      {filters.range === 'custom' && <>
        <label>Start date<input type="date" value={filters.from} max={filters.to || undefined} onChange={e => change('from', e.target.value)} /></label>
        <label>End date<input type="date" value={filters.to} min={filters.from || undefined} onChange={e => change('to', e.target.value)} /></label>
      </>}
      <label>Order source<select value={filters.source} onChange={e => change('source', e.target.value)}>{sources.map(source => <option key={source} value={source}>{sourceName(source)}</option>)}</select></label>
      <label className={styles.search}>{isTangyuan ? 'Search fillings' : 'Search tables'}<input type="search" value={filters.q} maxLength={120} placeholder={isTangyuan ? 'Search by flavor…' : 'Search products or toppings…'} onChange={e => change('q', e.target.value)} /></label>
    </div>
    <div className={styles.meta}>
      <span className={styles.printOnly}>{dateLabel(filters)} (WIB) · {sourceName(filters.source)}{query ? ` · Search: ${filters.q}` : ''}</span>
      <span>{stamp ? <>Last updated <time dateTime={new Date(updatedAt).toISOString()}>{stamp}</time></> : 'No successful update yet'}</span>
      <span className={styles.screenOnly}>{isTangyuan ? 'Dates use order creation time.' : 'Dates use order creation time. Search narrows tables and chart, not totals.'}</span>
    </div>
    <p role="status" className="sr-only">{notice}</p>
    {error && <p role="alert" className={styles.error}>{ready ? 'Could not refresh analytics. These numbers may be out of date.' : 'Could not load analytics.'} Select Refresh to try again.</p>}
    {!ready && !error && <p role="status" className={styles.empty}>{isTangyuan ? 'Loading Tangyuan filling counts…' : 'Loading preparation requirements and sales…'}</p>}
    {ready && !report && <p role="status" className={styles.empty}>Choose a valid start and end date. The end date must be on or after the start date.</p>}

    {report && summary && <>
      {isTangyuan && <section className={styles.prep} aria-labelledby="tangyuan-heading">
        <div className={styles.prepIntro}>
          <div><h2 id="tangyuan-heading">Tangyuan filling counts</h2><p>Total ordered includes all paid, non-cancelled orders. Still to prepare counts only received and preparing orders. Unassigned fillings are picked by the kitchen based on stock.</p></div>
        </div>
        <div className={styles.prepBody}>
          <DataTable name="Tangyuan filling counts" itemLabel="Filling" rows={fillings} columns={fillingColumns} initialSort="remaining" empty={query && report.tangyuanFillings.length ? 'No fillings match this search.' : 'No recorded fillings match these dates and sources.'} />
          {report.tangyuanMissing > 0 && <p className={styles.payment} role="status"><strong>{n(report.tangyuanMissing)} {report.tangyuanMissing === 1 ? 'bowl is' : 'bowls are'} excluded.</strong> These orders have missing or incomplete filling details. Check the original orders before using these counts for prep.</p>}
        </div>
      </section>}

      {view === 'prep' && <section className={styles.prep} aria-labelledby="prep-heading">
        <div className={styles.prepIntro}>
          <div><h2 id="prep-heading">Preparation Requirements</h2><p>Paid orders only. Received and Preparing still need production. Ready for pickup is already prepared.</p></div>
          <div className={styles.prepCount}><strong>{n(summary.needsPrep)}</strong><span>{summary.needsPrep === 1 ? 'order needs prep' : 'orders need prep'}</span></div>
        </div>
        <div className={styles.prepBody}>
          {!summary.needsPrep && <p className={styles.clear}>No paid orders need preparation for these dates and sources.</p>}
          {(summary.unpaid > 0 || summary.proof > 0) && <p className={`${styles.payment} ${styles.screenOnly}`}>Outside the prep list: <strong>{n(summary.unpaid)} unpaid</strong> · <strong>{n(summary.proof)} awaiting payment verification</strong></p>}
          <h3>Products to Prepare</h3>
          <DataTable name="Product preparation" itemLabel="Product" rows={prepProducts} columns={prepColumns} initialSort="remaining" empty={query ? empty : 'No paid product orders match these filters.'} showBreakdown />
          <h3>Topping Requirements</h3>
          <DataTable name="Topping requirements" itemLabel="Topping" rows={prepAddons} columns={prepColumns} initialSort="remaining" empty={query ? empty : 'No paid add-on selections match these filters.'} />
          {summary.missingSelections > 0 && <p className={styles.payment}>{n(summary.missingSelections)} order {summary.missingSelections === 1 ? 'line has' : 'lines have'} missing or unreadable customization. Check those orders before using topping totals.</p>}
          <p className={styles.note}>Toppings are counted in ordered portions. Included fillings, bases, and broths appear in each product’s Prep breakdown. Raw-material totals require verified recipe mappings.</p>
        </div>
      </section>}

      {view === 'sales' && <section className={`${styles.sales} ${styles.screenOnly}`} aria-labelledby="sales-heading">
        <h2 id="sales-heading">Sales Overview</h2>
        <dl className={styles.metrics}>{labels.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <p className={styles.note}>Demand includes all non-cancelled orders: {n(summary.paidOrders)} paid and {n(summary.orders - summary.paidOrders)} unpaid or unverified. Paid sales revenue uses the amount charged after discounts, fees, and tax. {n(summary.ready)} ready for pickup · {n(summary.fulfilled)} picked up.</p>
        <div className={styles.demandGrid}>
          <section className={styles.demandPanel} aria-labelledby="products-heading">
            <h3 id="products-heading">Product Demand</h3>
            <DataTable name="Product demand" itemLabel="Product" rows={products} columns={salesColumns} initialSort="ordered" empty={empty} />
            <p className={styles.note}>Orders counts each order once per product. Units ordered adds the quantities shown in Orders. Paid line revenue includes add-ons before discounts, fees, and tax.</p>
          </section>
          {chart.length > 0 && <figure className={styles.chart}>
            <figcaption>Top Products by Units Ordered</figcaption>
            <ol>{chart.map((row) => <li key={row.id}><div><span>{row.name}</span><strong>{n(row.ordered)}</strong></div><div className={styles.track} aria-hidden="true"><span style={{ width: `${(row.ordered / chart[0].ordered) * 100}%` }} /></div></li>)}</ol>
          </figure>}
        </div>
        <section className={styles.demandPanel} aria-labelledby="addons-heading">
          <h3 id="addons-heading">Add-on Demand</h3>
          <DataTable name="Add-on demand" itemLabel="Add-on" rows={addons} columns={addonColumns} initialSort="ordered" empty={query ? empty : 'No add-on selections match these filters.'} />
          <p className={styles.note}>Orders store the combined line price, not the price paid for each add-on. Included fillings aren’t add-on sales.</p>
        </section>
      </section>}
    </>}
  </div>;
}
