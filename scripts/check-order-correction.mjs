/* eslint-disable @typescript-eslint/no-unused-expressions -- Playwright MCP evaluates this function expression. */
async (page) => {
  const assert = (condition, label) => { if (!condition) throw new Error(label); };
  const order = { id: 'DL-EDIT-FIXTURE', queue: 'A013', status: 'Completed', payment: 'Paid', method: 'QRIS', source: 'Preorder',
    contact: 'Test customer · 081234567890', paymentProof: { uploadedAt: '2026-11-25T03:30:00.000Z' }, date: '2026-11-25T03:30:00.000Z',
    items: [{ id: 'bowl', productId: 'tang-yuan-soy-bowl', name: 'Tangyuan Bowl (3 pcs)', summary: 'Warm · Add-ons: Tangyuan Peanut, Tangyuan Red Bean', unitPrice: 35000, quantity: 1 }],
    costs: { subtotal: 35000, discount: 0, packaging: 0, tax: 0, delivery: 0, total: 35000 } };
  const addons = [{ id: 'peanut', name: 'Tangyuan Peanut', unitPrice: 5000 }, { id: 'red-bean', name: 'Tangyuan Red Bean', unitPrice: 5000 }];
  const path = `/api/admin/orders/${order.id}`;
  const history = [];
  const pageErrors = [];
  const unexpectedResponses = [];
  let failLoad = true, stale = true, writes = 0;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.unroute('**/api/**');
  const listener = error => pageErrors.push(error.message);
  const responseListener = response => {
    if (response.status() >= 400 && !(new URL(response.url()).pathname === `${path}/correction` && [409, 503].includes(response.status()))) unexpectedResponses.push(response.url());
  };
  page.on('pageerror', listener);
  page.on('response', responseListener);
  await page.route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url()).pathname;
    const success = data => route.fulfill({ json: { data } });
    const fail = (status, message) => route.fulfill({ status, json: { error: { message } } });
    if (url === '/api/auth/me') return success({ name: 'Fixture staff', role: 'admin' });
    if (url === path) return success(order);
    if (url === `${path}/payment-proof`) return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60"/>' });
    if (url !== `${path}/correction`) return success([]);
    if (request.method() === 'GET') {
      if (failLoad) { failLoad = false; return fail(503, 'Fixture connection failed.'); }
      return success({ revision: stale ? 'first' : 'next', total: order.costs.total, requiresPayment: true, willVerifyPayment: false, history,
        blocked: history.length ? 'This order already has a financial correction.' : null,
        lines: history.length ? [] : [{ id: 'bowl', name: 'Tangyuan Bowl (3 pcs)', quantity: 1, baseSummary: 'Warm', includedCount: 3, addons },
          { id: 'second-bowl', name: 'Second bowl', quantity: 2, baseSummary: 'Cold', includedCount: 3, addons: [addons[0]] }] });
    }
    assert(request.method() === 'PATCH', 'Only PATCH writes corrections');
    writes++;
    const edit = request.postDataJSON();
    assert(edit.qrisReceived === 25000 && edit.itemId === 'bowl' && edit.addonIds.length === 2, 'Send both removed add-ons and the actual payment');
    if (stale) { stale = false; return fail(409, 'This order changed. Reload it before saving a correction.'); }
    assert(edit.revision === 'next', 'Use the refreshed revision');
    history.push({ revision: 'next', originalTotal: 35000, correctedTotal: 25000, qrisReceived: 25000, actor: 'Fixture staff', date: order.date,
      reason: edit.reason, removed: addons.map(a => ({ ...a, quantity: 1 })) });
    order.items[0].unitPrice = 25000; order.items[0].summary = 'Warm · 3 included pieces';
    order.costs.subtotal = order.costs.total = 25000;
    return success(order);
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const dialog = page.getByRole('dialog', { name: 'Edit order A013' });
  try {
    await page.goto('http://localhost:3109/orders/DL-EDIT-FIXTURE');
    await page.getByRole('alert').getByText('Could not load order editing details.').waitFor();
    await button('Retry edit details').click();
    const results = ['Retry edit details reloads options'];
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await button('Edit order').press('Enter');
      await dialog.getByText('Included in the bowl').waitFor();
      assert(await dialog.getByText('3 pieces per bowl. These stay in the order.').isVisible(), 'Included Tangyuan remain separate');
      assert(await dialog.getByText(/Remove only add-ons that were not handed over/).isVisible(), 'Picked-up correction guidance');
      assert(await dialog.evaluate(el => el.getBoundingClientRect().width <= innerWidth && [...el.children].every(child => child.scrollWidth <= child.clientWidth + 1)), `${width}: dialog overflow`);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: page overflow`);
      if (width === 320) {
        await dialog.getByRole('combobox', { name: 'Item to correct' }).selectOption('second-bowl');
        await dialog.getByText('This applies to all 2 portions of this item.').waitFor();
        await button('Cancel').click();
      } else if (width === 390) await button('Close dialog').click();
      else await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      assert(await button('Edit order').evaluate(el => document.activeElement === el), `${width}: restores focus`);
    }
    assert(writes === 0, 'Dismissed edits never write');
    results.push('320, 390, 768, 1440px: open via keyboard, no overflow; item selector, Cancel, Close and Escape work');
    const fill = async () => {
      await button('Edit order').click();
      await dialog.getByRole('checkbox', { name: /Remove Tangyuan Peanut/ }).press('Space');
      await dialog.getByRole('checkbox', { name: /Remove Tangyuan Red Bean/ }).check();
      await dialog.getByText('Rp25.000', { exact: true }).waitFor();
      await dialog.getByLabel('QRIS amount received (Rp)', { exact: true }).fill('35000');
      await dialog.getByLabel('Reason for correction').fill('Customer did not order the add-ons.');
      await dialog.getByRole('checkbox', { name: 'I matched the payment in the merchant app.' }).check();
      assert(await button('Save changes').isDisabled(), 'Mismatch blocks save');
      await dialog.getByLabel('QRIS amount received (Rp)', { exact: true }).fill('25000');
      assert(await button('Save changes').isEnabled(), 'Matching QRIS and reason enable save');
    };
    await fill();
    await button('Save changes').click();
    await dialog.getByRole('alert').getByText(/This order changed/).waitFor();
    await button('Reload order').click();
    await dialog.waitFor({ state: 'hidden' });
    await fill();
    await button('Save changes').click();
    await dialog.waitFor({ state: 'hidden' });
    await page.getByText('Order corrected.', { exact: true }).waitFor();
    assert(await page.locator('[aria-current="step"]').innerText() === 'Picked up', 'Pickup status is preserved');
    await page.getByText('Order edit history', { exact: true }).press('Enter');
    await page.getByText('Rp35.000 to Rp25.000', { exact: true }).waitFor();
    await page.getByText('QRIS received: Rp25.000', { exact: true }).waitFor();
    assert(writes === 2 && !(await button('Edit order').count()) && pageErrors.length === 0 && unexpectedResponses.length === 0, `Save and lock, no unexpected errors: ${[...pageErrors, ...unexpectedResponses].join(', ')}`);
    results.push('Add-on checkboxes update total; invalid payment blocks save; Reload handles stale revision; correct amount saves and history opens');
    return results;
  } finally {
    page.off('pageerror', listener);
    page.off('response', responseListener);
    await page.goto('about:blank');
    await page.unroute('**/api/**');
  }
}
