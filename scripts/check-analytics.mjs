/* eslint-disable @typescript-eslint/no-unused-expressions -- Playwright MCP evaluates this function expression. */
async (page) => {
  const assert = (ok, detail) => { if (!ok) throw new Error(detail); };
  const base = 'http://localhost:3002';
  const button = name => page.getByRole('button', { name, exact: true });
  const exact = value => page.getByText(value, { exact: true });
  const errors = [];
  const requests = [];
  const date = '2026-11-10T17:00:00.000Z';
  const choices = [['qq-ball', 'QQ Ball'], ['extra-peanut', 'Tangyuan Peanut'], ['jasmine-tea-jelly', 'Jasmine Tea Jelly'], ['grass-jelly', 'Grass Jelly']].map(([id, name]) => ({ id, name, description: '', price: 4000 }));
  const catalog = [{ id: 'fixture-bowl', name: 'Tangyuan Bowl', shortName: 'Tangyuan Bowl', description: '', category: 'Soy Desserts', price: 25000, customization: { bases: [], toppings: choices }, maxToppings: 4 }, { id: 'fixture-drink', name: 'Classic Soy Milk', shortName: 'Classic Soy Milk', description: '', category: 'Soy Drinks', price: 15000, customization: { bases: [], toppings: [] } }];
  const item = (id, quantity, toppings, index = 0) => ({ id, productId: catalog[index].id, name: catalog[index].name, summary: '', unitPrice: index ? 15000 : 33000, quantity, selection: { toppings } });
  const order = (id, status, items, overrides = {}) => ({ id, contact: 'Fixture', date, source: 'Preorder', status, payment: 'Paid', method: 'QRIS', items, ...overrides });
  const active = order('pending', 'Confirmed', [item('a', 3, ['qq-ball', 'extra-peanut', 'jasmine-tea-jelly']), item('b', 2, ['qq-ball', 'grass-jelly'])]);
  const orders = [active, order('ready', 'Ready', [item('c', 1, ['qq-ball'])]), order('done', 'Completed', [item('d', 2, [], 1)], { source: 'Cashier' }), order('cancelled', 'Cancelled', [item('e', 80, ['qq-ball'])]), order('unpaid', 'Confirmed', [item('f', 70, ['qq-ball'])], { payment: 'Unpaid' }), order('proof', 'AwaitingVerification', [item('g', 60, ['qq-ball'])], { payment: 'Unpaid', paymentProof: { uploadedAt: date } }), order('previous-day', 'Completed', [item('h', 1, [], 1)], { date: '2026-11-10T16:59:59.999Z' })];
  let auth = 'admin';
  let fail = false;
  let releaseOrders;
  let holdOrders = new Promise(resolve => { releaseOrders = resolve; });
  await page.clock.setFixedTime(new Date('2026-11-21T12:00:00.000Z'));
  await page.unroute('**/api/**');
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    requests.push(path);
    const data = value => route.fulfill({ json: { data: value } });
    if (route.request().method() !== 'GET') throw new Error(`Unexpected write: ${path}`);
    if (path === '/api/auth/me') return data({ role: auth, name: 'Fixture staff' });
    if (path === '/api/admin/orders') {
      await holdOrders;
      return fail ? route.fulfill({ status: 503, json: { error: { message: 'Fixture failure' } } }) : data(orders);
    }
    if (path === '/api/admin/products') return data(catalog);
    if (path === '/api/event') return data({ name: 'Delisoy Campus Bazaar', location: 'Delisoy booth', date: '2026-11-11', pickup: '10:00 WIB', deadline: '', period: 'Bazar_Open' });
    return data([]);
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const table = name => page.getByRole('table', { name, exact: true });
  const row = (tableName, name) => table(tableName).getByRole('row').filter({ has: page.getByRole('rowheader', { name }) });
  const cell = (tableName, name, key) => row(tableName, name).locator(`[data-key="${key}"]`).last();
  const value = async (tableName, name, key, expected) => {
    await cell(tableName, name, key).waitFor();
    const actual = await cell(tableName, name, key).evaluate(el => el.lastChild.textContent.trim());
    assert(actual === expected, `${tableName}/${name}/${key}: expected ${expected}, got ${actual}`);
  };
  await page.goto(`${base}/analytics`);
  await exact('Loading preparation requirements and sales…').waitFor();
  assert(await button('Export CSV').isDisabled(), 'Loading cannot export');
  releaseOrders();
  holdOrders = null;
  for (const [width, height] of [[1440, 900], [1024, 900], [768, 900], [390, 844], [320, 720]]) {
    await page.setViewportSize({ width, height });
    await page.goto(`${base}/analytics`);
    await value('Product preparation', /Tangyuan Bowl/, 'remaining', '5');
    assert(await page.evaluate(() => {
      const main = document.querySelector('#main');
      return document.documentElement.scrollWidth <= innerWidth && main.scrollWidth <= main.clientWidth;
    }), `Page overflow at ${width}px`);
    if (width < 1024) {
      await button('Open navigation').click();
      await page.getByRole('link', { name: 'Sales & Preparation Analytics' }).waitFor();
      await page.keyboard.press('Escape');
      assert(await button('Open navigation').evaluate(el => el === document.activeElement), 'Drawer should restore focus');
    }
    if (width <= 768) await page.getByLabel('Sort product preparation').selectOption('name:true');
    else await table('Product preparation').getByRole('button', { name: 'Product', exact: true }).press('Enter');
    assert((await table('Product preparation').getByRole('rowheader').first().innerText()).startsWith('Classic Soy Milk'), 'Sort should put Classic Soy Milk first');
    if (width === 390 || width === 1440) {
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.screenshot({ path: `.playwright-mcp/analytics-${width}.png`, fullPage: true, animations: 'disabled' });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${base}/analytics`);
  const view = name => page.getByRole('navigation', { name: 'Analytics views' }).getByRole('link', { name, exact: true });
  await view('Sales Analytics').click();
  await value('Product demand', 'Tangyuan Bowl', 'orderCount', '2');
  await value('Product demand', 'Tangyuan Bowl', 'total', '6');
  await value('Add-on demand', /QQ Ball/, 'orderCount', '2');
  await value('Add-on demand', /QQ Ball/, 'total', '6');
  await value('Add-on demand', /QQ Ball/, 'revenue', 'Not recorded');
  await view('Preparation Planner').click();
  await value('Topping requirements', /Tangyuan Peanut/, 'remaining', '3');
  await value('Topping requirements', /Grass Jelly/, 'remaining', '2');
  await value('Topping requirements', /Jasmine Tea Jelly/, 'remaining', '3');
  await exact('1 unpaid').waitFor();
  await exact('1 awaiting payment verification').waitFor();
  const breakdown = row('Product preparation', /Tangyuan Bowl/).locator('summary');
  await breakdown.click();
  await page.getByText(/5 portions · QQ Ball/).first().waitFor();
  await breakdown.click();
  await page.getByLabel('Order dates (WIB)').selectOption('custom');
  await page.getByLabel('Start date').fill('2026-11-11');
  await page.getByLabel('End date').fill('2026-11-11');
  await view('Sales Analytics').click();
  await value('Product demand', 'Classic Soy Milk', 'total', '2');
  await page.getByLabel('Order source').selectOption('Preorder');
  await table('Product demand').getByRole('rowheader', { name: 'Classic Soy Milk' }).waitFor({ state: 'hidden' });
  assert(await table('Product demand').getByRole('rowheader', { name: 'Classic Soy Milk' }).count() === 0, 'Source filter');
  await page.getByRole('searchbox').fill('QQ Ball');
  await table('Add-on demand').getByRole('rowheader', { name: /Grass Jelly/ }).waitFor({ state: 'hidden' });
  await value('Add-on demand', /QQ Ball/, 'total', '6');
  assert(await table('Add-on demand').getByRole('rowheader').count() === 1, 'Search narrows add-on rows');
  await view('Preparation Planner').click();
  const file = page.waitForEvent('download');
  await button('Export CSV').click();
  const download = await file;
  assert(download.suggestedFilename() === 'delisoy-analytics.csv', 'CSV filename');
  const stream = await download.createReadStream();
  let csv = '';
  for await (const chunk of stream) csv += chunk.toString();
  assert(csv.includes('"QQ Ball","2","6","Not recorded"') && !csv.includes('Classic Soy Milk') && csv.includes('2026-11-11 to 2026-11-11'), 'CSV follows date, source and table search');
  await page.evaluate(() => { window.print = () => { document.body.dataset.printInvoked = 'true'; }; });
  await button('Print prep').click();
  assert(await page.locator('body').getAttribute('data-print-invoked') === 'true', 'Print action');
  await page.emulateMedia({ media: 'print' });
  assert(!await page.getByRole('heading', { name: 'Sales Overview' }).isVisible() && await table('Product preparation').isVisible() && !await page.getByRole('navigation', { name: 'Main navigation' }).isVisible(), 'Print keeps only prep report');
  await page.emulateMedia({ media: 'screen' });
  for (const [status, remaining, ready, fulfilled] of [['Preparing', '5', '1', '0'], ['Ready', '0', '6', '0'], ['Completed', '0', '1', '5']]) {
    active.status = status;
    await Promise.all([page.waitForResponse(r => new URL(r.url()).pathname === '/api/admin/orders'), button('Refresh').click()]);
    await button('Refresh').waitFor();
    await value('Product preparation', /Tangyuan Bowl/, 'remaining', remaining);
    await value('Product preparation', /Tangyuan Bowl/, 'ready', ready);
    await value('Product preparation', /Tangyuan Bowl/, 'fulfilled', fulfilled);
    await value('Product preparation', /Tangyuan Bowl/, 'total', '6');
  }
  await page.getByRole('searchbox').fill('not-on-menu');
  await exact('No names match this search. Try another product or topping.').first().waitFor();
  await page.getByRole('searchbox').fill('');
  await page.getByLabel('Order dates (WIB)').selectOption('today');
  await exact('No confirmed demand matches these filters.').first().waitFor();
  for (const range of ['week', 'month', 'all']) {
    await page.getByLabel('Order dates (WIB)').selectOption(range);
    await page.waitForURL(url => url.searchParams.get('range') === range);
  }
  fail = true;
  await button('Refresh').click();
  await page.getByRole('alert').filter({ hasText: /Could not refresh analytics/ }).waitFor();
  assert(await button('Print prep').isDisabled() && await button('Export CSV').isDisabled(), 'Stale report cannot be printed or exported');
  auth = 'customer';
  const callsBefore = requests.filter(path => path === '/api/admin/orders').length;
  await page.reload();
  await exact('Admin access is required for this workspace.').waitFor();
  assert(requests.filter(path => path === '/api/admin/orders').length === callsBefore, 'Unauthenticated role does not fetch report');
  assert(!requests.some(path => path.startsWith('/api/admin/orders/')), 'Analytics issued an individual order request');
  assert(!errors.length, `Browser errors: ${errors.join(', ')}`);
  return 'Passed: five viewport widths, mobile drawer, sorting, details, status transitions, date/source/search, CSV contents, print media, refresh failure, and authorization.';
}
