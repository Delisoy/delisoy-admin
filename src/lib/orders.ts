import { costs, nextStatus, sourceLabel, stages, statusLabel, type Order, type Status } from './workspace.ts';

export const pageSize = 10;
export const orderViews = ['Active', 'AwaitingVerification', ...stages, 'Cancelled', 'All'] as const;
export type OrderView = (typeof orderViews)[number];
export type FulfillmentStatus = 'Confirmed' | 'Preparing' | 'Ready';

export function paymentState(order: Order) {
  return order.payment === 'Paid' ? 'Paid' : order.paymentProof ? 'Check' : 'Unpaid';
}

export function matchesView(order: Order, view: OrderView) {
  return view === 'All' || (view === 'Active' ? order.status !== 'Completed' && order.status !== 'Cancelled' : order.status === view);
}

function readOption<T extends string>(params: Pick<URLSearchParams, 'get'>, key: string, values: readonly T[], fallback: T) {
  return values.find(value => value === params.get(key)) ?? fallback;
}

export function readOrderFilters(params: Pick<URLSearchParams, 'get'>) {
  return {
    q: params.get('q') ?? '',
    status: readOption(params, 'status', orderViews, 'Active'),
    source: readOption(params, 'source', ['All', 'Preorder', 'App_Onsite', 'Cashier'] as const, 'All'),
    payment: readOption(params, 'payment', ['All', 'Check', 'Unpaid', 'Paid'] as const, 'All'),
    method: readOption(params, 'method', ['All', 'Cash', 'QRIS'] as const, 'All'),
  };
}

export type OrderFilters = ReturnType<typeof readOrderFilters>;
export const defaultOrderFilters = readOrderFilters(new URLSearchParams());

export function orderListHref(filters: OrderFilters, page = 1) {
  const query = new URLSearchParams();
  for (const key of Object.keys(filters) as (keyof OrderFilters)[]) {
    if (filters[key] !== defaultOrderFilters[key]) query.set(key, filters[key]);
  }
  if (page > 1) query.set('page', String(page));
  return query.size ? `/orders?${query}` : '/orders';
}

export function parsePage(value: string) {
  const page = Number(value);
  return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(page) ? page : null;
}

export function filterOrders(orders: Order[], { q, source, payment, method }: OrderFilters) {
  const search = q.trim().toLowerCase();
  return orders.filter(order =>
    (source === 'All' || order.source === source) &&
    (payment === 'All' || paymentState(order) === payment) &&
    (method === 'All' || (order.payment === 'Paid' && order.method === method)) &&
    `${order.queue ?? ''} ${order.id} ${order.name} ${order.phone}`.toLowerCase().includes(search),
  );
}

const priority = (status: Status) => status === 'AwaitingVerification' ? 0 : status === 'Completed' || status === 'Cancelled' ? 2 : 1;

export function sortOrders(a: Order, b: Order) {
  const rank = priority(a.status);
  return rank - priority(b.status) || (rank === 2 ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) || a.id.localeCompare(b.id);
}

export function orderDetailRows(orders: Order[], filters: OrderFilters): (string | number)[][] {
  const stamp = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta', dateStyle: 'short', timeStyle: 'medium' });
  const rows: (string | number)[][] = [['Order number', 'Order ID', 'Created (WIB)', 'Customer', 'Source', 'Status', 'Payment', 'Payment method', 'Menu', 'Variant / options', 'Add-ons', 'Item note', 'Qty', 'Unit price incl. add-ons (IDR)', 'Line total (IDR)', 'Order note', 'Order subtotal (IDR)', 'Discount (IDR)', 'Packaging (IDR)', 'Tax (IDR)', 'Delivery (IDR)', 'Order total (IDR)']];
  for (const order of filterOrders(orders, filters).filter(o => matchesView(o, filters.status)).sort(sortOrders)) {
    const total = costs(order.items, order.costs);
    order.items.forEach((item, index) => {
      const selection = item.selection && typeof item.selection === 'object' ? item.selection : {};
      const note = 'note' in selection && typeof selection.note === 'string' ? selection.note : '';
      const summary = note && item.summary.endsWith(` · ${note}`) ? item.summary.slice(0, -note.length - 3) : item.summary;
      const pieces = summary.split(' · ');
      const addons = pieces.find(piece => piece.startsWith('Add-ons: '))?.slice(9) ?? ('toppings' in selection && Array.isArray(selection.toppings) ? selection.toppings.filter(x => typeof x === 'string').join(', ') : '');
      rows.push([order.queue ?? order.id, order.id, stamp.format(new Date(order.date)), order.name, sourceLabel(order.source), statusLabel(order.status), order.payment, order.method, item.name, pieces.filter(piece => !piece.startsWith('Add-ons: ')).join(' · '), addons, note, item.quantity, item.price, item.quantity * item.price, index ? '' : order.note,
        ...(index ? ['', '', '', '', '', ''] : [total.subtotal, order.costs?.discount ?? 0, total.packaging, total.tax, order.costs?.delivery ?? 0, total.total])]);
    });
  }
  return rows;
}

export function eligibleStage(order: Order): FulfillmentStatus | null {
  if (order.payment !== 'Paid') return null;
  return order.status === 'Confirmed' || order.status === 'Preparing' || order.status === 'Ready' ? order.status : null;
}

export type BulkIssue = { order: string; detail: string };

export async function advanceOrders(
  orders: Order[],
  stage: FulfillmentStatus,
  read: (id: string) => Promise<Order>,
  update: (id: string, status: Status) => Promise<Order>,
) {
  const updated: Order[] = [];
  const issues: BulkIssue[] = [];
  const target = nextStatus(stage)!;
  // ponytail: cap concurrency for a single page; move orchestration server-side if a bulk API is added.
  for (let i = 0; i < orders.length; i += 3) {
    const results = await Promise.all(orders.slice(i, i + 3).map(async order => {
      try {
        const current = await read(order.id);
        if (eligibleStage(current) !== stage) return { detail: 'Status or payment changed. Review the latest order before trying again.' };
        const saved = await update(order.id, target);
        return saved.status === target ? { saved } : { detail: 'The update could not be confirmed. Check the latest status before trying again.' };
      } catch (error) {
        return { detail: error instanceof Error ? error.message : 'Update not confirmed. Check the latest status before trying again.' };
      }
    }));
    results.forEach((result, index) => {
      const order = orders[i + index];
      if ('saved' in result && result.saved) updated.push(result.saved);
      else issues.push({ order: order.queue ?? order.id, detail: result.detail! });
    });
  }
  return { updated, issues };
}
