/* eslint-disable @typescript-eslint/no-unused-expressions -- Playwright MCP evaluates this function expression. */
async (page) => {
  const base = 'http://localhost:3002';
  const assert = (ok, detail) => { if (!ok) throw new Error(detail); };
  const button = (name, root = page) => root.getByRole('button', { name, exact: true });
  const table = name => page.getByRole('table', { name, exact: true });
  const dialog = () => page.getByRole('dialog');
  const eventId = 'b8f15727-afbc-4578-8709-7d56af8c85b2';
  const item = { key: '["Product","classic-soy-milk"]', name: 'Classic Soy Milk', kind: 'Product', product: null };
  const broth = { key: '["Broth","tang-yuan-soy-bowl","soy-milk"]', name: 'Soy Milk Broth', kind: 'Broth', product: 'Tangyuan Bowl' };
  const filling = { key: '["Filling","tang-yuan-soy-bowl","peanut"]', name: 'Included Peanut Filling', kind: 'Filling', product: 'Tangyuan Bowl' };
  const bowl = { key: '["Product","tang-yuan-soy-bowl"]', name: 'Tangyuan Bowl', kind: 'Product', product: null, options: [broth.key, filling.key] };
  const addon = { key: '["Add-on","extra-peanut"]', name: 'Extra Peanut Tangyuan', kind: 'Add-on', product: null };
  const settings = { targets: [item, bowl, broth, filling, addon], versions: [{ id: 'bowl-cost', key: bowl.key, effectiveOn: '2026-11-21', amount: 15300, included: bowl.options, evidence: 'Fixture bundle' }], events: [{ id: eventId, name: 'Campus Bazaar', day: '2026-11-21', active: true }], references: [{ name: item.name, key: item.key, amount: 9100 }, { name: 'Complete Dessert Bowl', key: null, amount: 14050 }] };
  const day = '2026-11-21';
  const expenses = [{ id: 'expense-1', eventId, day, category: 'Booth rental', description: 'Booth rent', amount: 15000, notes: '', revision: 1 }];
  const requests = [];
  const errors = [];
  let fail = false;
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
    if (path === '/api/event') return data({ name: 'Campus Bazaar', location: 'Campus booth', date: day, pickup: '', deadline: '', period: 'Bazar_Open' });
    if (path === '/api/admin/finance/settings') return data(settings);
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
      const hpp = include ? 30000 : 0;
      const netRevenue = gross - discounts;
      const summary = { gross, discounts, adjustments: 0, packaging: 0, tax: 0, delivery: 0, netRevenue, knownHpp: hpp, hpp, grossProfit: netRevenue - hpp, expenses: outstanding, netProfit: netRevenue - hpp - outstanding, margin: gross ? -2.27 : null };
      const rows = include ? [{ key: item.key, name: item.name, kind: 'Product', units: 2, netRevenue: 29000, hpp: 18200, grossProfit: 10800, margin: 37.24 }, { key: 'addon', name: 'QQ Ball', kind: 'Add-on', units: 1, netRevenue: 4000, hpp: 1350, grossProfit: 2650, margin: 66.25 }] : [];
      const trend = include ? [...(url.searchParams.get('from') < day ? [{ day: '2026-11-20', ...summary, netRevenue: 0, hpp: 0, grossProfit: 0 }] : []), { day, ...summary }] : [];
      const orders = !include ? { total: 0, paid: 0, pending: 0, paidRevenue: 0, pendingRevenue: 0 }
        : mode === 'awaiting-verification' ? { total: 1, paid: 0, pending: 1, paidRevenue: 0, pendingRevenue: 15000 }
          : mode === 'verified-awaiting-pickup' ? { total: 1, paid: 1, pending: 0, paidRevenue: 29000, pendingRevenue: 0 }
            : projection ? { total: 2, paid: 1, pending: 1, paidRevenue: 29000, pendingRevenue: 15000 } : { total: 1, paid: 1, pending: 0, paidRevenue: 44000, pendingRevenue: 0 };
      return data({ summary, orders, trend, rows, expenses: scoped, postedAdjustments: [], expenseBreakdown: scoped.map(x => ({ name: x.category, amount: x.amount })), quality: { undated: 0, paidCancellations: 0, awaitingPickup: 0, legacyLines: 0, estimatedLines: projection && include ? 1 : 0, expensesConfirmed: reviewed, unresolvedComponents: [] } });
    }
    if (!path.startsWith('/api/admin/finance/')) return data([]);
    const body = request.postDataJSON();
    if (path.endsWith('/hpp')) { settings.versions.unshift({ id: 'v1', ...body }); return data({}, 201); }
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
  for (const [width, height] of [[1440, 900], [768, 900], [390, 844], [320, 720]]) {
    await page.setViewportSize({ width, height });
    await page.goto(`${base}/analytics?view=finance`);
    await page.getByRole('heading', { name: 'Financial Overview' }).waitFor();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Horizontal page overflow at ${width}px`);
    assert(await anchor('Financial Analytics').getAttribute('aria-current') === 'page', 'Current tab');
    if (width === 1440 || width === 390) {
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.screenshot({ path: `.playwright-mcp/finance-${width}.png`, animations: 'disabled' });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  assert(await page.getByLabel('Order scope').inputValue() === 'all', 'All orders is the default');
  await page.getByText('1 paid (Rp29.000) · 1 unpaid or unverified (Rp15.000)', { exact: false }).waitFor();
  await page.getByLabel('Order scope').selectOption('awaiting-verification');
  await page.getByText('0 paid (Rp0) · 1 unpaid or unverified (Rp15.000)', { exact: false }).waitFor();
  await page.getByText('Rp16.000', { exact: true }).waitFor();
  await page.getByLabel('Order scope').selectOption('verified-awaiting-pickup');
  await page.getByText('1 paid (Rp29.000) · 0 unpaid or unverified (Rp0)', { exact: false }).waitFor();
  assert(new URL(page.url()).searchParams.get('finMode') === 'verified-awaiting-pickup', 'Order scope is shareable');
  await page.getByLabel('Order scope').selectOption('picked-up');
  await page.getByText('1 paid pickups', { exact: true }).waitFor();
  assert(requests.some(q => q.includes('mode=picked-up')), 'Picked-up mode reaches backend');
  await table('Master HPP').getByRole('rowheader', { name: addon.name }).waitFor();
  assert(await table('Master HPP').getByRole('rowheader', { name: /Soy Milk Broth|Included Peanut Filling/ }).count() === 0, 'Bundled broth and filling are not standalone costs');
  await button(`Add HPP version for ${bowl.name}`).click();
  assert(await dialog().getByLabel('Soy Milk Broth').isChecked() && await dialog().getByLabel('Included Peanut Filling').isChecked(), 'Bowl editor preserves bundle settings');
  assert(await dialog().getByLabel('Cost item').locator('option').filter({ hasText: /Soy Milk Broth|Included Peanut Filling/ }).count() === 0, 'Bundled options cannot be added as standalone costs');
  await page.keyboard.press('Escape');
  await page.getByText('−Rp1.000', { exact: true }).waitFor();
  await page.getByText('View daily figures', { exact: true }).click();
  await table('Daily financial figures').waitFor();
  await page.getByLabel('Sort profitability').selectOption('loss');
  await table('Product Profitability').getByText(item.name).waitFor();
  await table('Add-on Profitability').getByText('QQ Ball').waitFor();
  await page.getByLabel('Reporting period').selectOption('today');
  await page.getByText('No recorded activity in this period.').waitFor();
  await page.getByRole('heading', { name: 'No Paid Pickups in This Period' }).waitFor();
  assert(await page.getByRole('link', { name: 'View paid orders ready for pickup' }).getAttribute('href') === '/orders?status=Ready&payment=Paid', 'Empty report points to the paid pickup queue');
  await page.getByLabel('Order scope').selectOption('all');
  await page.getByRole('heading', { name: 'No Matching Orders in This Period' }).waitFor();
  await page.getByLabel('Reporting period').selectOption('week');
  await table('Product Profitability').waitFor();
  await page.getByLabel('Reporting period').selectOption('custom');
  await page.getByLabel('Start date').fill(day);
  await page.getByLabel('End date').fill(day);
  const eventReport = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === '/api/admin/finance' && url.searchParams.get('from') === day && url.searchParams.get('to') === day && url.searchParams.get('event') === eventId;
  });
  await page.getByLabel('Bazaar event').selectOption(eventId);
  await eventReport;
  await table('Product Profitability').waitFor();
  assert(requests.some(q => q.includes(`from=${day}&to=${day}`) && q.includes(eventId)), 'Date and event reach the backend together');
  async function readCsv(trigger, filename) {
    const file = page.waitForEvent('download');
    await trigger.click();
    const download = await file;
    assert(download.suggestedFilename() === `delisoy-${filename}.csv`, 'CSV filename');
    let body = '';
    for await (const part of await download.createReadStream()) body += part.toString();
    assert(body.includes('Campus Bazaar') && body.includes(day), 'CSV scope');
    return body;
  }
  const sectionExport = name => page.getByRole('heading', { name, exact: true }).locator('..').getByRole('button', { name: 'Export CSV' });
  assert((await readCsv(button('Export summary'), 'financial-summary')).includes('"Estimated Net Profit","-1000"'), 'Summary CSV uses server profit');
  assert((await readCsv(sectionExport('Product Profitability'), 'product-profitability')).includes('"Classic Soy Milk","2","29000"'), 'Product CSV uses server values');
  assert((await readCsv(sectionExport('Add-on Profitability'), 'add-on-profitability')).includes('"QQ Ball","1","4000"'), 'Add-on CSV uses server values');
  await button('Confirm coverage').click();
  await dialog().getByRole('checkbox').check();
  await button('Confirm coverage', dialog()).click();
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
  await page.getByText('Spreadsheet reference costs (not approved)', { exact: true }).click();
  await button('Review reference for Classic Soy Milk').click();
  assert(await dialog().getByLabel('HPP per selling unit (IDR)').inputValue() === '9100', 'Reference is presented for review');
  await dialog().getByLabel('Cost source or evidence').fill('Fixture invoice');
  await button('Save record', dialog()).click();
  await table('Master HPP').getByText('Rp9.100', { exact: true }).waitFor();
  fail = true;
  await button('Refresh').click();
  await page.getByRole('alert').filter({ hasText: 'Fixture report unavailable.' }).waitFor();
  assert(await button('Export summary').isDisabled(), 'Stale report not exported');
  await anchor('Sales Analytics').click();
  await page.getByRole('heading', { name: 'Sales Overview', exact: true }).waitFor();
  await anchor('Preparation Planner').click();
  await page.getByRole('heading', { name: 'Preparation Requirements', exact: true }).waitFor();
  assert(errors.length === 0, errors.join(', '));
  return 'Finance fixture checks passed: 320–1440px, tabs, financial periods/events, negative and empty views, daily figures, HPP reference, expense CRUD and coverage, CSV, and error handling.';
}
