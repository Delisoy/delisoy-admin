import assert from 'node:assert/strict';
import { catalogProductSchema, needsFillingReview, newProduct, seedCatalog } from '../src/lib/catalog.ts';
import { advanceOrders, eligibleStage, filterOrders, matchesView, orderDetailRows, orderListHref, pageSize, parsePage, readOrderFilters, sortOrders } from '../src/lib/orders.ts';
import { seedWorkspace } from '../src/lib/workspace.ts';
import { analyticsWindow, csvText, readAnalyticsFilters, summarizeAnalytics } from '../src/lib/analytics.ts';

for (const product of seedCatalog()) catalogProductSchema.parse(product);
const draft = newProduct();
assert.equal(draft.active, false);
assert.equal(draft.customization.toppings.length, 0);
const option = (id: string, price = 0) => ({ id, name: id, description: '', price });
const product = {
  ...draft, id: 'tang-yuan-soy-bowl', name: 'Tangyuan Bowl (3 pcs)', shortName: 'Tangyuan Bowl', category: 'Soy Desserts',
  price: 25000, maxToppings: 2, image: `/api/catalog-images/${'a'.repeat(64)}`,
  customization: {
    bases: [], toppings: [option('extra-black-sesame', 5000), option('extra-peanut', 5000)],
    broths: [option('soy-milk')],
    includedFillings: { label: 'Choose Tangyuan Fillings', requiredTotal: 3, choices: [option('black-sesame'), option('red-bean'), option('peanut')] },
  },
};
assert.deepEqual(catalogProductSchema.parse(product).customization, product.customization);
assert(!catalogProductSchema.safeParse({ ...product, customization: { ...product.customization, defaultBrothId: 'missing' } }).success);
assert(!catalogProductSchema.safeParse({ ...product, customization: { ...product.customization, broths: [option('soy-milk', 1000)] } }).success);
assert(!catalogProductSchema.safeParse({ ...product, customization: { ...product.customization, includedFillings: { ...product.customization.includedFillings, requiredTotal: 4 } } }).success);
const fixedBowl = catalogProductSchema.parse({ ...product, customization: { ...product.customization, includedFillings: { ...product.customization.includedFillings, mode: 'fixed' } } });
const fixedMix = ['black-sesame', 'peanut', 'red-bean'].map(id => ({ id, quantity: 1 }));
assert.equal(needsFillingReview(fixedBowl, { fillings: fixedMix }), true);
assert.equal(needsFillingReview(fixedBowl, { unassignedFillings: 3 }), false);
assert.equal(needsFillingReview(catalogProductSchema.parse(product), { unassignedFillings: 3 }), true);
assert(!catalogProductSchema.safeParse({ ...fixedBowl, id: 'other-product' }).success);
assert(!catalogProductSchema.safeParse({ ...fixedBowl, customization: { ...fixedBowl.customization, includedFillings: { ...fixedBowl.customization.includedFillings, choices: [option('black-sesame')] } } }).success);
console.log('Catalog form checks passed: empty draft, per-product options, image reference, free broth, and three included pieces.');

const seed = seedWorkspace().orders[0];
const paid = { ...seed, payment: 'Paid' as const };
const orders = Array.from({ length: 22 }, (_, i) => ({ ...paid, id: `A${String(i).padStart(2, '0')}`, queue: undefined, source: i < 12 ? 'Cashier' as const : 'Preorder' as const }));
const filters = readOrderFilters(new URLSearchParams('q=A&status=Confirmed&payment=Paid&source=Cashier&method=Cash'));
const filtered = filterOrders(orders.toReversed(), filters).sort(sortOrders).filter(order => matchesView(order, filters.status));
assert.equal(filtered.length, 12);
assert.deepEqual(filtered.slice(pageSize).map(order => order.id), ['A10', 'A11']);
assert.match(orderListHref(filters, 2), /page=2$/);
assert.equal(parsePage('2'), 2);
for (const page of ['0', '-1', '1.5', '1e0', 'NaN', '9007199254740992']) assert.equal(parsePage(page), null);
assert.equal(eligibleStage(seed), null);
assert.equal(eligibleStage({ ...paid, status: 'AwaitingVerification' }), null);
assert.equal(eligibleStage({ ...seed, paymentProof: { uploadedAt: seed.date } }), null);

const patched: [string, string][] = [];
const batch = await advanceOrders(orders.slice(0, 4), 'Confirmed', async id => ({ ...paid, id, status: id === 'A01' ? 'Ready' : 'Confirmed' }), async (id, status) => {
  patched.push([id, status]);
  if (id === 'A02') throw new Error('Invalid order status transition.');
  return { ...paid, id, status };
});
assert.deepEqual(patched, [['A00', 'Preparing'], ['A02', 'Preparing'], ['A03', 'Preparing']]);
assert.deepEqual(batch.updated.map(order => order.id), ['A00', 'A03']);
assert.deepEqual(batch.issues.map(issue => issue.order), ['A01', 'A02']);
console.log('Orders checks passed: stable filtering and paging, selection eligibility, partial success, and concurrent status conflicts.');

const analyticsCatalog = [{ ...product, customization: { ...product.customization, toppings: [
  { ...option('qq-ball', 4000), name: 'QQ Ball' }, { ...option('extra-peanut', 5000), name: 'Tangyuan Peanut' },
  { ...option('jasmine-tea-jelly'), name: 'Jasmine Tea Jelly' }, { ...option('grass-jelly'), name: 'Grass Jelly' },
] } }];
const now = new Date('2026-11-21T16:59:00Z');
const today = { ...readAnalyticsFilters(new URLSearchParams('range=today')) };
const window = analyticsWindow(today, now)!;
assert.equal(window.start, Date.parse('2026-11-20T17:00:00Z'));
assert.equal(window.end, Date.parse('2026-11-21T17:00:00Z'));
assert.equal(analyticsWindow({ ...today, range: 'week' }, now)?.start, Date.parse('2026-11-14T17:00:00Z'));
assert.equal(analyticsWindow({ ...today, range: 'month' }, now)?.start, Date.parse('2026-10-22T17:00:00Z'));
assert.equal(analyticsWindow({ ...today, range: 'custom', from: '2026-02-30', to: '2026-03-06' }), null);
assert.equal(analyticsWindow({ ...today, range: 'custom', from: '2026-11-21', to: '2026-11-21' })?.end, window.end);
const first = { ...paid, id: 'test-order', status: 'Confirmed' as const, source: 'Preorder' as const, date: '2026-11-20T17:00:00Z',
  items: [
    { ...paid.items[0], id: 'a', productId: product.id, name: product.name, price: 34000, quantity: 2, selection: { toppings: ['qq-ball', 'qq-ball', 'extra-peanut', 'grass-jelly'], brothId: 'soy-milk', temperature: 'Warm', fillings: [{ id: 'peanut', quantity: 2 }, { id: 'black-sesame', quantity: 1 }] } },
    { ...paid.items[0], id: 'b', productId: product.id, name: product.name, price: 29000, quantity: 1, selection: { toppings: ['qq-ball', 'jasmine-tea-jelly'] } },
  ], costs: { subtotal: 97000, discount: 2000, packaging: 1000, delivery: 0, tax: 0, total: 96000 },
};
const excluded = [
  { ...first, id: 'cancelled', status: 'Cancelled' as const },
  { ...first, id: 'unpaid', payment: 'Unpaid' as const },
  { ...first, id: 'proof', payment: 'Unpaid' as const, status: 'AwaitingVerification' as const, paymentProof: { uploadedAt: first.date } },
  { ...first, id: 'midnight', date: '2026-11-21T17:00:00Z' },
];
const exportRows = orderDetailRows([first, { ...first, id: 'other-source', source: 'Cashier' }], readOrderFilters(new URLSearchParams('source=Preorder')));
assert.equal(exportRows.length, 3);
assert.deepEqual(exportRows.slice(1).map(row => [row[1], row[12], row[14], row.at(-1)]), [[first.id, 2, 68000, 96000], [first.id, 1, 29000, '']]);
for (const [status, remaining, ready, fulfilled] of [['Confirmed', 3, 0, 0], ['Preparing', 3, 0, 0], ['Ready', 0, 3, 0], ['Completed', 0, 0, 3]] as const) {
  const report = summarizeAnalytics([{ ...first, status }, first, ...excluded], analyticsCatalog, 'All', window);
  assert.deepEqual(report.summary, { orders: 3, paidOrders: 1, productUnits: 9, addonUnits: 24, revenue: 96000, needsPrep: remaining ? 1 : 0, ready: ready ? 1 : 0, fulfilled: fulfilled ? 1 : 0, unpaid: 1, proof: 1, missingSelections: 0 });
  const row = report.products[0];
  assert.deepEqual([row.remaining, row.ready, row.fulfilled, row.orderCount, row.ordered, row.total, row.revenue], [remaining, ready, fulfilled, 3, 9, 3, 97000]);
  assert.deepEqual(report.addons.map(row => [row.name, row.orderCount, row.ordered, row.total, row.remaining]), [['QQ Ball', 3, 9, 3, remaining], ['Tangyuan Peanut', 3, 6, 2, remaining ? 2 : 0], ['Grass Jelly', 3, 6, 2, remaining ? 2 : 0], ['Jasmine Tea Jelly', 3, 3, 1, remaining ? 1 : 0]]);
  assert.equal([...row.breakdown.values()].find(part => part.kind === 'Included filling' && part.name === 'peanut')?.total, 4);
}
const signatureOrders = (['A015', 'A016', 'A018'] as const).map(id => ({
  ...first, id, status: id === 'A016' ? 'Ready' as const : 'AwaitingVerification' as const,
  payment: id === 'A016' ? 'Paid' as const : 'Unpaid' as const,
  items: [{ ...first.items[0], productId: 'deli-signature-bowl', name: 'Deli Signature Bowl', quantity: 1, price: 28000, selection: { toppings: [] } }],
}));
const signature = summarizeAnalytics(signatureOrders, analyticsCatalog, 'All', window).products[0];
assert.deepEqual([signature.orderCount, signature.ordered, signature.total, signature.remaining, signature.ready, signature.fulfilled, signature.revenue], [3, 3, 1, 0, 1, 0, 28000]);
assert.equal(summarizeAnalytics([first], analyticsCatalog, 'Cashier', window).summary.orders, 0);
assert.equal(summarizeAnalytics([], analyticsCatalog, 'All', window).products.length, 0);

const customMix = { ...first.items[0], selection: { fillings: [{ id: 'red-bean', quantity: 3 }], toppings: ['extra-peanut'] } };
const fixedMixLine = { ...first.items[0], selection: { fillings: fixedMix } };
const bowls = [
  { ...first, items: [customMix, customMix, { ...customMix, id: 'other-product', productId: 'other-bowl' }] },
  { ...first, id: 'ready-fixed', status: 'Ready' as const, source: 'Cashier' as const, items: [fixedMixLine] },
  { ...first, id: 'picked-up-fixed', status: 'Completed' as const, items: [fixedMixLine] },
  { ...first, id: 'unassigned-prep', status: 'Preparing' as const, items: [{ ...first.items[0], selection: { unassignedFillings: 3 } }] },
  { ...first, id: 'unassigned-ready', status: 'Ready' as const, items: [{ ...first.items[1], selection: { unassignedFillings: 3 } }] },
  { ...first, id: 'unrecorded', items: [
    { ...first.items[0], selection: undefined },
    { ...first.items[1], selection: { fillings: [{ id: 'red-bean', quantity: 1 }] } },
    { ...first.items[1], id: 'duplicate-filling', selection: { fillings: [{ id: 'red-bean', quantity: 2 }, { id: 'red-bean', quantity: 1 }] } },
  ] },
  ...excluded.map(order => ({ ...order, items: [customMix] })),
];
const fillingCounts = (report: ReturnType<typeof summarizeAnalytics>) => report.tangyuanFillings.map(row => [row.name, row.total, row.remaining]).sort();
const bowlReport = summarizeAnalytics(bowls, [fixedBowl], 'All', window);
assert.deepEqual(fillingCounts(bowlReport), [['Unassigned fillings', 9, 6], ['black-sesame', 4, 0], ['peanut', 4, 0], ['red-bean', 10, 6]]);
assert.equal(bowlReport.tangyuanMissing, 4);
const cashierBowls = summarizeAnalytics(bowls, [fixedBowl], 'Cashier', window);
assert.deepEqual(fillingCounts(cashierBowls), [['black-sesame', 2, 0], ['peanut', 2, 0], ['red-bean', 2, 0]]);
assert.equal(cashierBowls.tangyuanMissing, 0);

assert.equal(csvText([[' =1', 'a"b', -1]]), '"\' =1","a""b","-1"');
console.log('Analytics checks passed: WIB dates, quantity/variant math, revenue, payment exclusions, exclusive status buckets, source and CSV.');
