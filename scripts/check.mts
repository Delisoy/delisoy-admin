import assert from 'node:assert/strict';
import { catalogProductSchema, newProduct, seedCatalog } from '../src/lib/catalog.ts';
import { advanceOrders, eligibleStage, filterOrders, matchesView, orderListHref, pageSize, parsePage, readOrderFilters, sortOrders } from '../src/lib/orders.ts';
import { seedWorkspace } from '../src/lib/workspace.ts';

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
