import { z } from 'zod';
import { tangyuanId, type CatalogProduct } from './catalog.ts';
import { costs, type Order } from './workspace.ts';

export const presets = { all: 'All dates', today: 'Today', week: 'Last 7 days', month: 'Last 30 days', custom: 'Custom range' } as const;
export const sources = ['All', 'Preorder', 'App_Onsite', 'Cashier'] as const;
const presetSchema = z.enum(Object.keys(presets) as (keyof typeof presets)[]);
const sourceSchema = z.enum(sources);
const dateSchema = z.iso.date();
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' });

export function readAnalyticsFilters(params: Pick<URLSearchParams, 'get'>) {
  const get = (key: string) => params.get(key) ?? undefined;
  return {
    range: presetSchema.safeParse(get('range')).data ?? 'all',
    from: dateSchema.safeParse(get('from')).data ?? '',
    to: dateSchema.safeParse(get('to')).data ?? '',
    source: sourceSchema.safeParse(get('source')).data ?? 'All',
    q: (get('q') ?? '').slice(0, 120),
  } as const;
}

export type AnalyticsFilters = ReturnType<typeof readAnalyticsFilters>;

export function analyticsWindow(filters: Pick<AnalyticsFilters, 'range' | 'from' | 'to'>, now = new Date()) {
  const today = dayFormat.format(now);
  const { range, from, to } = filters;
  if (range === 'all') return { start: -Infinity, end: Infinity };
  if (range === 'custom' && (!dateSchema.safeParse(from).success || !dateSchema.safeParse(to).success || from > to)) return null;
  const midnight = (date: string) => Date.parse(`${date}T00:00:00+07:00`);
  const day = 86_400_000;
  const start = range === 'custom' ? midnight(from) : midnight(today) - ({ today: 0, week: 6, month: 29 }[range]) * day;
  return { start, end: midnight(range === 'custom' ? to : today) + day };
}

const selectionSchema = z.object({
  toppings: z.array(z.string().min(1)).optional(),
  fillings: z.array(z.object({ id: z.string().min(1), quantity: z.number().int().min(1).max(20) })).optional(),
  unassignedFillings: z.number().int().min(1).max(20).optional(),
  baseId: z.string().optional(),
  brothId: z.string().optional(),
  temperature: z.enum(['Warm', 'Cold']).optional(),
});

type Stage = 'received' | 'preparing' | 'ready' | 'fulfilled';
const paidStages = { Confirmed: 'received', Preparing: 'preparing', Ready: 'ready', Completed: 'fulfilled' } as const;
const tally = () => ({ received: 0, preparing: 0, ready: 0, fulfilled: 0, remaining: 0, total: 0, ordered: 0 });
const add = (qty: ReturnType<typeof tally>, stage: Stage | undefined, count: number) => {
  qty.ordered += count;
  if (!stage) return;
  qty[stage] += count;
  qty.total += count;
  if (stage === 'received' || stage === 'preparing') qty.remaining += count;
};

export type DemandRow = ReturnType<typeof tally> & { id: string; name: string; orderCount: number };
const demand = (id: string, name: string): DemandRow => ({ id, name, orderCount: 0, ...tally() });
type ComponentKind = 'Add-on' | 'Included filling' | 'Unassigned filling' | 'Base' | 'Broth';
type ComponentRow = DemandRow & { kind: ComponentKind; unit: string };
type ProductRow = DemandRow & { revenue: number; breakdown: Map<string, ComponentRow> };
export const byDemand = (a: DemandRow, b: DemandRow) => b.ordered - a.ordered || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
export const byPrep = (a: DemandRow, b: DemandRow) => b.remaining - a.remaining || b.total - a.total || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

export function summarizeAnalytics(orders: readonly Order[], catalog: readonly CatalogProduct[], source: AnalyticsFilters['source'], window: NonNullable<ReturnType<typeof analyticsWindow>>) {
  const productsById = new Map(catalog.map(product => [product.id, product]));
  const toppingNames = new Map<string, Set<string>>();
  for (const { customization } of catalog) for (const choice of customization.toppings) {
    const names = toppingNames.get(choice.id) ?? new Set<string>();
    names.add(choice.name);
    toppingNames.set(choice.id, names);
  }
  const products = new Map<string, ProductRow>();
  const components = new Map<string, ComponentRow>();
  const seen = new Set<string>();
  const summary = { orders: 0, paidOrders: 0, productUnits: 0, addonUnits: 0, revenue: 0, needsPrep: 0, ready: 0, fulfilled: 0, unpaid: 0, proof: 0, missingSelections: 0 };
  let tangyuanMissing = 0;

  for (const order of orders) {
    const date = Date.parse(order.date);
    if (date < window.start || date >= window.end || !Number.isFinite(date) || (source !== 'All' && source !== order.source) || seen.has(order.id)) continue;
    seen.add(order.id);
    if (order.status === 'Cancelled') continue;
    summary.orders++;
    const stage = order.payment === 'Paid' && order.status !== 'AwaitingVerification' ? paidStages[order.status] : undefined;
    if (!stage) {
      if (order.paymentProof || order.payment === 'Paid') summary.proof++;
      else summary.unpaid++;
    } else {
      summary.paidOrders++;
      summary.revenue += costs(order.items, order.costs).total;
      if (stage === 'ready' || stage === 'fulfilled') summary[stage]++;
      else summary.needsPrep++;
    }
    const counted = new Set<DemandRow>();
    const itemsSeen = new Set<string>();
    for (const line of order.items) {
      if (itemsSeen.has(line.id)) continue;
      itemsSeen.add(line.id);
      const product = productsById.get(line.productId);
      const options = product?.customization;
      let row = products.get(line.productId);
      if (!row) {
        row = { ...demand(line.productId, product?.name ?? line.name), revenue: 0, breakdown: new Map() };
        products.set(line.productId, row);
      }
      add(row, stage, line.quantity);
      counted.add(row);
      if (stage) row.revenue += line.price * line.quantity;
      summary.productUnits += line.quantity;
      const selection = selectionSchema.safeParse(line.selection);
      const savedFillings = selection.data?.fillings;
      const unassigned = line.productId === tangyuanId && selection.data?.unassignedFillings === 3 && !savedFillings?.length;
      const incompleteFillings = line.productId === tangyuanId && (
        selection.data?.unassignedFillings !== undefined || !savedFillings || new Set(savedFillings.map(({ id }) => id)).size !== savedFillings.length ||
        savedFillings.reduce((sum, entry) => sum + entry.quantity, 0) !== 3
      );
      if (stage && incompleteFillings && !unassigned) tangyuanMissing += line.quantity;
      if (!selection.success || (!unassigned && !selection.data.toppings && !selection.data.fillings)) {
        if (stage) summary.missingSelections++;
        if (!selection.success) continue;
      }

      const record = (kind: ComponentKind, id: string, name: string, quantity: number, unit: string) => {
        // Included options are scoped to the product; matching labels don't make them interchangeable.
        const key = JSON.stringify(kind === 'Add-on' ? [kind, id, name] : [kind, line.productId, id]);
        const global = components.get(key) ?? { ...demand(key, name), kind, unit };
        const local = row.breakdown.get(key) ?? { ...demand(key, name), kind, unit };
        add(global, stage, quantity);
        add(local, stage, quantity);
        counted.add(global);
        counted.add(local);
        components.set(key, global);
        row.breakdown.set(key, local);
      };
      const { toppings, fillings, baseId, brothId, temperature } = selection.data;
      for (const id of new Set(toppings)) {
        const names = toppingNames.get(id);
        const choice = options?.toppings.find(choice => choice.id === id);
        const name = choice?.name ?? (names?.size === 1 ? [...names][0] : id);
        record('Add-on', id, name, line.quantity, 'portions');
        summary.addonUnits += line.quantity;
      }
      if (!stage) continue;
      const fillingQuantities = new Map<string, number>();
      for (const { id, quantity } of incompleteFillings ? [] : (fillings ?? [])) fillingQuantities.set(id, (fillingQuantities.get(id) ?? 0) + quantity);
      for (const [id, quantity] of fillingQuantities) record('Included filling', id, options?.includedFillings?.choices.find(choice => choice.id === id)?.name ?? id, quantity * line.quantity, 'pieces');
      if (unassigned) record('Unassigned filling', 'unassigned', 'Unassigned fillings', 3 * line.quantity, 'pieces');
      if (baseId) record('Base', baseId, options?.bases.find(choice => choice.id === baseId)?.name ?? baseId, line.quantity, 'selections');
      if (brothId) record('Broth', `${brothId}:${temperature ?? ''}`, [options?.broths?.find(choice => choice.id === brothId)?.name ?? brothId, temperature].filter(Boolean).join(' · '), line.quantity, 'selections');
    }
    for (const row of counted) row.orderCount++;
  }
  const tangyuanFillings = [...(products.get(tangyuanId)?.breakdown.values() ?? [])].filter(row => row.kind === 'Included filling' || row.kind === 'Unassigned filling');
  return { summary, products: [...products.values()], addons: [...components.values()].filter(row => row.kind === 'Add-on'), tangyuanFillings, tangyuanMissing };
}

export function csvText(rows: (string | number)[][]) {
  return rows.map(row => row.map(value => {
    const text = String(value);
    const safe = typeof value === 'string' && /^(?:\s*[=+\-@]|[\t\r\n])/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  }).join(',')).join('\r\n');
}
