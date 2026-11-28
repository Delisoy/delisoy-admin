/* eslint-disable @typescript-eslint/no-unused-expressions -- Playwright MCP evaluates this function expression. */
async (page) => {
  const base = new URL(page.url()).port === '3109' ? 'http://localhost:3109' : 'http://localhost:3002';
  const assert = (ok, detail) => { if (!ok) throw new Error(detail); };
  const button = (name, root = page) => root.getByRole('button', { name, exact: true });
  const table = name => page.getByRole('table', { name, exact: true });
  const dialog = () => page.getByRole('dialog');
  const eventId = 'b8f15727-afbc-4578-8709-7d56af8c85b2';
  const item = { key: '["Product","classic-soy-milk"]', name: 'Classic Soy Milk', kind: 'Product', price: 15000 };
  const broth = { key: '["Broth","tang-yuan-soy-bowl","soy-milk"]', name: 'Soy Milk Broth', kind: 'Broth', product: 'Tangyuan Bowl' };
  const filling = { key: '["Filling","tang-yuan-soy-bowl","peanut"]', name: 'Included Peanut Filling', kind: 'Filling', product: 'Tangyuan Bowl' };
  const bowl = { key: '["Product","tang-yuan-soy-bowl"]', name: 'Tangyuan Bowl', kind: 'Product', product: null, options: [broth.key, filling.key] };
  const addon = { key: '["Add-on","extra-peanut"]', name: 'Extra Peanut Tangyuan', kind: 'Add-on', price: 5000, portion: '1 pc' };
  const settings = { targets: [item, { ...bowl, price: 25000, defaultIncluded: bowl.options }, addon], revisions: { [item.key]: 'soy-cost' }, versions: [{ id: 'bowl-cost', key: bowl.key, amount: 15300, included: bowl.options, evidence: 'Fixture bundle' }, { id: 'soy-cost', key: item.key, amount: 9100, included: [] }], events: [{ id: eventId, name: 'Campus Bazaar', day: '2026-11-21', active: true }], references: [] };
  const day = '2026-11-21';
  const expenses = [{ id: 'expense-1', eventId, day, category: 'Booth rental', description: 'Booth rent', amount: 15000, notes: '', revision: 1 }];
  const requests = [];
  const errors = [];
  const signatureOrders = ['A015', 'A016', 'A018'].map(queue => ({
    id: `DL-${queue}`, queue, date: `${day}T10:00:00Z`, source: 'Preorder', method: 'QRIS', contact: 'Fixture Customer',
    status: queue === 'A016' ? 'Ready' : 'AwaitingVerification', payment: queue === 'A016' ? 'Paid' : 'Unpaid',
    items: [{ id: `line-${queue}`, productId: 'deli-signature-bowl', name: 'Deli Signature Bowl', unitPrice: 28000, quantity: 1, summary: '', selection: { toppings: [] } }],
  }));
  let fail = false;
  let failDetail = false;
  let reviewed = false;
  await page.clock.setFixedTime(new Date('2026-11-22T10:00:00Z'));
  await page.unroute('**/api/**');
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const data = (value, status = 200) => route.fulfill({ status, json: { data: value } });
    if (path === '/api/auth/me') return data({ name: 'Fixture Staff', role: 'admin' });
    if (path === '/api/admin/orders') return data(signatureOrders);
    if (path === '/api/event') return data({ name: 'Campus Bazaar', location: 'Campus booth', date: day, pickup: '', deadline: '', period: 'Bazar_Open' });
    if (path === '/api/admin/finance/settings') return data(settings);
    if (path === '/api/admin/finance/history/order-details') return data([{ orderNumber: 'A016', orderId: 'DL-A016', menu: 'Deli Signature Bowl', quantity: 1, verified: true, status: 'Ready', variant: 'Soy Milk', orderDay: day, netRevenue: 32000, menuUnitPrice: null, addons: [{ name: 'Soy Pudding' }] }]);
    if (path === '/api/admin/finance/history') {
      const statement = { rows: [{ id: 'signature', name: 'Deli Signature Bowl', ordered: 3, paid: 1, revenue: 32000, hpp: 15251, grossProfit: 16749, pendingRevenue: 56000 }], netRevenue: 32000, hpp: 15251, grossProfit: 16749, expenses: 1000, netProfit: 15749, discounts: 0, refunds: 0, reductions: 0 };
      return data({ statement, summary: statement, orders: { total: 3, paid: 1, pending: 2, paidRevenue: 32000, pendingRevenue: 56000 }, expenses: [], postedAdjustments: [], quality: { unresolvedComponents: [] } });
    }
    if (path === '/api/admin/finance/order-details') {
      if (failDetail) return route.fulfill({ status: 503, json: { error: { message: 'Fixture export unavailable.' } } });
      assert(url.searchParams.get('mode') === 'all' && url.searchParams.get('event') === eventId && url.searchParams.get('source') === 'Preorder', 'Order detail uses the current status, event, and source');
      if (url.searchParams.get('from') > day) return data([]);
      assert(url.searchParams.get('from') === day && url.searchParams.get('to') === day, 'Order detail uses the current dates');
      const common = { orderId: 'DL-FIXTURE', orderNumber: 'A016', customerName: '=Fixture', orderDay: day, saleDay: day, payment: 'Paid', activity: 'Sale', quantity: 1, discount: 0, refund: 0, salesReduction: 0 };
      return data([
        { ...common, menu: item.name, addons: [], menuUnitPrice: 15000, menuSales: 15000, addonSales: 0, gross: 15000, netRevenue: 15000, hpp: 8000, grossProfit: 7000 },
        { ...common, menu: 'Chocolate Soy Milk', addons: [{ name: 'QQ Ball', unitsPerMenu: 1, unitPrice: 4000 }], menuUnitPrice: 18000, menuSales: 18000, addonSales: 4000, gross: 22000, netRevenue: 22000, hpp: 12000, grossProfit: 10000 },
        { ...common, menu: 'Tangyuan Bowl', addons: [{ name: 'Extra Peanut', unitsPerMenu: 1, unitPrice: null }], menuUnitPrice: null, menuSales: null, addonSales: null, gross: 30000, netRevenue: 30000, hpp: null, grossProfit: null },
      ]);
    }
    if (path === '/api/admin/finance') {
      requests.push(url.searchParams.toString());
      if (fail) return route.fulfill({ status: 503, json: { error: { message: 'Fixture report unavailable.' } } });
      const include = url.searchParams.get('from') <= day && url.searchParams.get('to') >= day && url.searchParams.get('event') !== 'unassigned';
      const mode = url.searchParams.get('mode');
      const projection = mode !== 'picked-up';
      const scoped = include ? expenses : [];
      const outstanding = scoped.reduce((sum, x) => sum + x.amount, 0);
      const gross = include ? mode === 'awaiting-verification' ? 16000 : mode === 'verified-awaiting-pickup' ? 30000 : 45000 : 0;
      const discounts = include ? 1000 : 0;
      const soyHpp = 2 * settings.versions.find(x => x.key === item.key).amount;
      const hpp = include ? 11800 + soyHpp : 0;
      const netRevenue = gross - discounts;
      const netProfit = netRevenue - hpp - outstanding;
      const summary = { gross, discounts, adjustments: 0, packaging: 0, tax: 0, delivery: 0, netRevenue, knownHpp: hpp, hpp, grossProfit: netRevenue - hpp, expenses: outstanding, netProfit, margin: netRevenue ? Math.round(netProfit / netRevenue * 10000) / 100 : null };
      const rows = include ? [{ key: item.key, name: item.name, kind: 'Product', units: 2, netRevenue: 29000, hpp: soyHpp, grossProfit: 29000 - soyHpp, margin: Math.round((29000 - soyHpp) / 29000 * 10000) / 100 }, { key: 'addon', name: 'QQ Ball', kind: 'Add-on', units: 1, netRevenue: 4000, hpp: 1350, grossProfit: 2650, margin: 66.25 }] : [];
      const trend = include ? [...(url.searchParams.get('from') < day ? [{ day: '2026-11-20', ...summary, netRevenue: 0, hpp: 0, grossProfit: 0 }] : []), { day, ...summary }] : [];
      const orders = !include ? { total: 0, paid: 0, pending: 0, paidRevenue: 0, pendingRevenue: 0 }
        : mode === 'awaiting-verification' ? { total: 1, paid: 0, pending: 1, paidRevenue: 0, pendingRevenue: 15000 }
          : mode === 'verified-awaiting-pickup' ? { total: 1, paid: 1, pending: 0, paidRevenue: 29000, pendingRevenue: 0 }
            : projection ? { total: 2, paid: 1, pending: 1, paidRevenue: 29000, pendingRevenue: 15000 } : { total: 1, paid: 1, pending: 0, paidRevenue: 44000, pendingRevenue: 0 };
      return data({ summary, orders, trend, rows, expenses: scoped, postedAdjustments: [], expenseBreakdown: scoped.map(x => ({ name: x.category, amount: x.amount })), quality: { undated: 0, paidCancellations: 0, awaitingPickup: 0, legacyLines: 0, expensesConfirmed: reviewed, unresolvedComponents: [] } });
    }
    if (!path.startsWith('/api/admin/finance/')) return data([]);
    const body = request.postDataJSON();
    if (path.endsWith('/hpp')) { const id = crypto.randomUUID(); assert(!('evidence' in body || 'effectiveOn' in body), 'HPP saves without evidence or an effective date'); assert(body.expectedVersion === (settings.revisions[body.key] ?? null), 'HPP save includes the revision'); settings.versions.unshift({ id, ...body }); settings.revisions[body.key] = id; return data({}, 201); }
    if (path.endsWith('/expenses')) { expenses.push({ ...body, id: 'expense-new', revision: 1 }); return data({}, 201); }
    if (path.includes('/expenses/')) {
      const index = expenses.findIndex(x => path.endsWith(x.id));
      assert(expenses[index].revision === body.revision, 'Expense revision transmitted');
      if (request.method() === 'DELETE') { expenses.splice(index, 1); return route.fulfill({ status: 204 }); }
      expenses[index] = { ...expenses[index], ...body, revision: body.revision + 1 }; return data({});
    }
    if (path.endsWith('/expense-review')) { reviewed = true; return data({}); }
    throw new Error(`Unexpected request: ${path}`);
  });
  const anchor = name => page.getByRole('navigation', { name: 'Analytics views' }).getByRole('link', { name, exact: true });
  await page.goto(`${base}/analytics?view=finance`);
  await table('Profit by menu').getByText('Rp16.749').waitFor();
  await button('Deli Signature Bowl').click();
  await dialog().getByRole('link', { name: 'A016' }).waitFor();
  await page.keyboard.press('Escape');
  for (const [width, height] of [[1440, 900], [768, 900], [390, 844], [320, 720]]) {
    await page.setViewportSize({ width, height });
    await page.goto(`${base}/analytics?view=finance&finRange=month`);
    await page.getByRole('heading', { name: 'Financial Overview' }).waitFor();
    const legend = page.getByRole('list', { name: 'Chart legend' });
    await legend.waitFor();
    assert(await legend.getByRole('listitem').count() === 4, 'Four labeled chart series');
    assert(await legend.evaluate(el => [...el.querySelectorAll('li')].every(item => {
      const sample = item.querySelector('line');
      const plotted = el.closest('figure').querySelector(`g[data-series="${item.dataset.series}"] line`);
      return sample && plotted && getComputedStyle(sample).stroke === getComputedStyle(plotted).stroke && getComputedStyle(sample).strokeDasharray === getComputedStyle(plotted).strokeDasharray;
    })), 'Legend colors and dash patterns match chart lines');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Horizontal page overflow at ${width}px`);
    assert(await anchor('Financial Analytics').getAttribute('aria-current') === 'page', 'Current tab');
    if (width === 1440 || width === 390) {
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.screenshot({ path: `.playwright-mcp/finance-${width}.png`, animations: 'disabled' });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  assert(await page.getByLabel('Order scope').inputValue() === 'all', 'All orders is the default');
  await page.getByText('1 paid (Rp29.000) · 1 unpaid or unverified (Rp15.000 projected)', { exact: false }).waitFor();
  await page.getByLabel('Order scope').selectOption('awaiting-verification');
  await page.getByText('0 paid (Rp0) · 1 unpaid or unverified (Rp15.000 projected)', { exact: false }).waitFor();
  await page.getByText('Rp16.000', { exact: true }).waitFor();
  await page.getByLabel('Order scope').selectOption('verified-awaiting-pickup');
  await page.getByText('1 paid (Rp29.000) · 0 unpaid or unverified (Rp0 projected)', { exact: false }).waitFor();
  assert(new URL(page.url()).searchParams.get('finMode') === 'verified-awaiting-pickup', 'Order scope is shareable');
  await page.getByLabel('Order scope').selectOption('picked-up');
  await page.getByText('1 paid pickups', { exact: true }).waitFor();
  assert(requests.some(q => q.includes('mode=picked-up')), 'Picked-up mode reaches backend');
  await table('Master HPP').getByText('Classic Soy Milk', { exact: true }).waitFor();
  assert(await table('Master HPP').getByText(/Soy Milk Broth|Included Peanut Filling/).count() === 0, 'Broth and fillings are not separate HPP items');
  await button('Edit HPP for Classic Soy Milk').click();
  assert(await dialog().locator('input[type="date"]').count() === 0, 'There is no effective-date field');
  await dialog().getByLabel('HPP per selling unit (IDR)').fill('8000');
  await page.keyboard.press('Escape');
  assert(await button('Edit HPP for Classic Soy Milk').evaluate(el => el === document.activeElement), 'Escape closes the HPP dialog and returns focus');
  await page.keyboard.press('Enter');
  await dialog().getByLabel('HPP per selling unit (IDR)').fill('8000');
  await button('Save HPP', dialog()).click();
  await table('Master HPP').getByText('Rp8.000', { exact: true }).waitFor();
  await table('Profitability Breakdown').getByRole('row').filter({ hasText: item.name }).getByText('Rp16.000', { exact: true }).waitFor();
  await page.getByLabel('Cost group').selectOption('Add-on');
  await table('Master HPP').getByText('Rp5.000', { exact: true }).waitFor();
  await button('Edit HPP for Extra Peanut Tangyuan').click();
  await dialog().getByLabel('HPP per selling unit (IDR)').fill('3000');
  await button('Save HPP', dialog()).click();
  await table('Master HPP').getByText('Rp3.000', { exact: true }).waitFor();
  await page.getByLabel('Cost group').selectOption('Product');
  await page.getByText('Rp1.200', { exact: true }).first().waitFor();
  await page.getByText('View daily figures', { exact: true }).click();
  await table('Daily financial figures').waitFor();
  await page.getByLabel('Sort profitability').selectOption('loss');
  await table('Profitability Breakdown').getByText(item.name).waitFor();
  await table('Profitability Breakdown').getByText('QQ Ball').waitFor();
  await page.getByRole('combobox', { name: 'Items', exact: true }).selectOption('Product');
  await table('Profitability Breakdown').getByText('QQ Ball').waitFor({ state: 'hidden' });
  await page.getByRole('combobox', { name: 'Items', exact: true }).selectOption('All items');
  await page.getByLabel('Reporting period').selectOption('today');
  await page.getByText('No recorded activity in this period.').waitFor();
  await page.getByText('Reporting details', { exact: true }).click();
  assert(await page.getByRole('link', { name: 'View paid orders ready for pickup' }).getAttribute('href') === '/orders?status=Ready&payment=Paid', 'Empty report points to the paid pickup queue');
  await page.getByLabel('Order scope').selectOption('all');
  await page.getByLabel('Reporting period').selectOption('week');
  await table('Profitability Breakdown').waitFor();
  await page.getByLabel('Reporting period').selectOption('custom');
  await page.getByLabel('Start date').fill(day);
  await page.getByLabel('End date').fill(day);
  const eventReport = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === '/api/admin/finance' && url.searchParams.get('from') === day && url.searchParams.get('to') === day && url.searchParams.get('event') === eventId;
  });
  await page.getByLabel('Bazaar event').selectOption(eventId);
  await eventReport;
  await table('Profitability Breakdown').waitFor();
  assert(requests.some(q => q.includes(`from=${day}&to=${day}`) && q.includes(eventId)), 'Date and event reach the backend together');
  const sourceReport = page.waitForResponse(response => new URL(response.url()).searchParams.get('source') === 'Preorder' && new URL(response.url()).pathname === '/api/admin/finance');
  await page.getByLabel('Order source').selectOption('Preorder');
  await sourceReport;
  async function readCsv(trigger, filename, hasScope = true) {
    const file = page.waitForEvent('download');
    await trigger.click();
    const download = await file;
    assert(download.suggestedFilename() === `delisoy-${filename}.csv`, 'CSV filename');
    let body = '';
    for await (const part of await download.createReadStream()) body += part.toString();
    if (hasScope) assert(body.includes('Campus Bazaar') && body.includes(day), 'CSV scope');
    return body;
  }
  const sectionExport = name => page.getByRole('heading', { name, exact: true }).locator('..').getByRole('button', { name: 'Export CSV' });
  assert((await readCsv(button('Export summary'), 'financial-summary')).includes('"Estimated Net Profit","1200"'), 'Summary CSV uses server profit');
  const detailButton = button('Export Order Details CSV');
  const detailCsv = await readCsv(detailButton, `order-details-all-${day}-to-${day}`, false);
  assert(detailCsv.split('\r\n').length === 4 && detailCsv.match(/"A016","DL-FIXTURE"/g)?.length === 3, 'One header and three menus with the Orders number and ID');
  assert(detailCsv.includes('"\'=Fixture"') && detailCsv.includes('"QQ Ball × 1 @ 4000 IDR","18000","18000","4000"'), 'Spreadsheet-safe name and separate add-on price');
  assert(detailCsv.includes('"Extra Peanut × 1","","","","30000"'), 'Unknown add-on price leaves the split blank');
  failDetail = true;
  await detailButton.click();
  await page.getByRole('alert').filter({ hasText: 'Fixture export unavailable.' }).waitFor();
  failDetail = false;
  await page.getByLabel('Reporting period').selectOption('today');
  await page.getByText('No recorded activity in this period.').waitFor();
  const emptyCsv = await readCsv(detailButton, 'order-details-all-2026-11-22-to-2026-11-22', false);
  assert(emptyCsv.split('\r\n').length === 1, 'Empty order detail CSV contains only column headers');
  await page.getByLabel('Reporting period').selectOption('custom');
  assert((await readCsv(sectionExport('Profitability Breakdown'), 'profitability')).includes('"Classic Soy Milk","2","29000","16000"'), 'Profitability CSV uses current HPP');
  await page.getByRole('combobox', { name: 'Items', exact: true }).selectOption('Add-on');
  assert((await readCsv(sectionExport('Profitability Breakdown'), 'profitability')).includes('"QQ Ball","1","4000"'), 'Add-on CSV uses server values');
  await button('Confirm coverage').click();
  await dialog().getByRole('checkbox').check();
  await button('Confirm coverage', dialog()).click();
  const details = page.locator('details').filter({ has: page.getByText('Reporting details', { exact: true }) }).first();
  if (!(await details.getAttribute('open'))) await page.getByText('Reporting details', { exact: true }).click();
  await page.getByText('Expense records reviewed for this period.').waitFor();
  await button('Add expense').click();
  await dialog().getByLabel('Expense date').fill(day);
  await dialog().getByLabel('Category').selectOption('Transportation');
  await dialog().getByLabel('Description').fill('Local delivery');
  await dialog().getByLabel('Amount (IDR)').fill('3000');
  await button('Save record', dialog()).click();
  await table('Operating expenses').getByText('Local delivery').waitFor();
  await page.getByLabel('Expense category').selectOption('Transportation');
  await table('Operating expenses').getByText('Booth rent').waitFor({ state: 'hidden' });
  await button('Edit Local delivery').click();
  await dialog().getByLabel('Amount (IDR)').fill('4500');
  await button('Save record', dialog()).click();
  await page.getByText('Filtered total: Rp4.500').waitFor();
  const body = await readCsv(sectionExport('Operating Expenses'), 'expenses');
  assert(body.includes('4500') && !body.includes('Booth rent') && body.includes('Campus Bazaar'), 'Expense CSV reflects active filters');
  await button('Delete Local delivery').click();
  await page.keyboard.press('Escape');
  assert(expenses.some(x => x.description === 'Local delivery'), 'Escape cancels deletion');
  await button('Delete Local delivery').click();
  await button('Delete expense', dialog()).click();
  await table('Operating expenses').waitFor({ state: 'hidden' });
  fail = true;
  await button('Refresh').click();
  await page.getByRole('alert').filter({ hasText: 'Fixture report unavailable.' }).waitFor();
  assert(await button('Export summary').isDisabled(), 'Stale report not exported');
  await anchor('Sales Analytics').click();
  await page.getByRole('heading', { name: 'Sales Overview', exact: true }).waitFor();
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const signature = table('Product demand').getByRole('row').filter({ hasText: 'Deli Signature Bowl' });
    const values = await signature.locator('td').evaluateAll(cells => cells.map(cell => cell.lastChild.textContent));
    assert(JSON.stringify(values) === JSON.stringify(['3', '3', '1', '2', 'Rp28.000']), 'Product demand separates ordered units from paid units');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Sales overflow at ${width}px`);
  }
  const salesCsv = await readCsv(button('Export CSV'), 'analytics', false);
  assert(salesCsv.includes('"Deli Signature Bowl","3","3","1","2","28000"'), 'Sales CSV matches Product Demand');
  await anchor('Preparation Planner').click();
  await page.getByRole('heading', { name: 'Preparation Requirements', exact: true }).waitFor();
  const prep = table('Product preparation').getByRole('row').filter({ hasText: 'Deli Signature Bowl' });
  const qty = await prep.locator('td').evaluateAll(cells => cells.map(cell => cell.lastChild.textContent));
  assert(JSON.stringify(qty) === JSON.stringify(['0', '0', '0', '1', '0', '1']), 'Only the paid signature bowl appears in preparation counts');
  assert(errors.length === 0, errors.join(', '));
  return 'Finance passed: 320–1440px, product/add-on Master HPP, catalog selling prices, evidence-free cost saves, filters, profitability CSV, expenses, and Sales/Preparation regression.';
}
