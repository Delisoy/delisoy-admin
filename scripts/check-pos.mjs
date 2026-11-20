/* eslint-disable @typescript-eslint/no-unused-expressions -- Playwright MCP evaluates this function expression. */
async page => {
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const choice = (id, name, price = 0) => ({ id, name, price, description: '' });
  const products = ['Tangyuan Bowl', 'Classic Soy Milk', 'Jasmine Soy Milk Tea', 'Soy Pudding Bowl', 'Chocolate Soy Milk', 'Deli Signature Bowl'].map((name, i) => ({ id: `pos-fixture-${i}`, name, shortName: name, category: i % 2 ? 'Soy Drinks' : 'Soy Desserts', description: 'Fixture menu item', price: 25000, image: ['/images/products/tangyuan/tang-yuan-bowl.webp', '/images/products/soy-drink/delisoy-original-soy-drink.webp', '/images/products/soy-drink/delisoy-jasmine-soy-milk-tea.webp', '/images/products/soy-pudding/soy-pudding-bowl.webp', '/images/products/soy-drink/delisoy-chocolate-soy-drink.webp', '/images/products/deli-signature-bowl.webp'][i], active: true, available: i !== 5, iceLevels: [], defaultIce: null, sugarLevels: [], defaultSugar: null, maxToppings: i === 0 ? 2 : 0, customization: { bases: [], toppings: i === 0 ? [choice('jelly', 'Jasmine Tea Jelly', 3000), choice('qq', 'QQ Ball', 4000)] : [], ...(i === 0 ? { broths: [choice('soy', 'Soy Milk'), choice('jasmine', 'Jasmine Milk Tea'), choice('chocolate', 'Chocolate Soy Milk')], includedFillings: { label: 'Choose fillings', requiredTotal: 3, choices: [choice('sesame', 'Black Sesame'), choice('peanut', 'Peanut')] } } : {}) } }));
  const event = { name: 'Delisoy Campus Bazaar', location: 'Fixture booth', date: '2026-11-19', pickup: '10:00–16:00 WIB', deadline: '', period: 'Bazar_Open', packagingFee: 2000, taxPercent: 8, qrisImage: '/images/branding/icon.png' };
  const writes = [];
  const errors = [];
  const onError = error => errors.push(error.message);
  page.on('pageerror', onError);
  const routeFixture = async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const reply = (data, status = 200) => route.fulfill({ status, json: { data } });
    if (request.method() === 'GET') return reply(({ '/api/auth/me': { name: 'Fixture Staff', role: 'admin' }, '/api/admin/products': products, '/api/event': event })[path] ?? []);
    assert(path === '/api/admin/orders' && request.method() === 'POST', `Unexpected write ${path}`);
    const body = request.postDataJSON();
    writes.push(body);
    if (writes.length === 1) return route.fulfill({ status: 503, json: { error: { message: 'Fixture response lost' } } });
    return reply({ id: 'fixture-order-1', queue: 'A001', contact: `${body.contact.name} · ${body.contact.phone}`, payment: 'Paid', method: 'QRIS', status: 'Confirmed', source: 'Cashier', date: new Date().toISOString(), items: body.items.map((line, i) => ({ id: `saved-${i}`, productId: line.productId, name: 'Tangyuan Bowl', summary: 'Fixture bowl', unitPrice: 25000, quantity: line.quantity })) }, 201);
  };
  const button = (name, within = page) => within.getByRole('button', { name, exact: typeof name === 'string' });
  const bowl = button(/^Tangyuan Bowl/);
  const dialog = name => page.getByRole('dialog', { name });
  const custom = dialog('Customize Tangyuan Bowl');
  const order = dialog('Current order');
  const saveShot = name => page.screenshot({ path: `../.playwright-mcp/${name}.png`, animations: 'disabled' });
  const qris = page.getByRole('img', { name: 'QRIS payment code' });
  const checkQris = async amount => {
    await page.getByText(`Scan to pay ${amount}`, { exact: true }).waitFor();
    const source = await qris.getAttribute('src');
    assert(source && new URL(source, page.url()).pathname === event.qrisImage, `Expected the configured QRIS image, got ${source}`);
    assert(await qris.evaluate(async image => { await image.decode(); return image.naturalWidth > 0; }), 'QRIS image decodes');
  };
  await page.unroute('**/api/**');
  await page.route('**/api/**', routeFixture);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  try {
    for (const [width, height] of [[1440,900], [1920,1080], [768,900], [390,844]]) {
      await page.setViewportSize({ width, height });
      await page.goto('http://localhost:3002/pos');
      await bowl.waitFor();
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.addStyleTag({ content: 'nextjs-portal{display:none}' });
      assert(await page.evaluate(() => document.querySelector('#workspace-content').scrollWidth <= document.querySelector('#workspace-content').clientWidth), `${width}: no page overflow`);
      assert(await button(/Deli Signature Bowl.*Sold out/).isDisabled(), 'Sold out is not orderable');
      await saveShot(`pos-after-${width}`);
      await bowl.click();
      const add = button('Add to bag', custom);
      assert(await add.isDisabled(), 'Cannot skip required broth and fillings');
      await custom.getByRole('radio', { name: 'Jasmine Milk Tea', exact: true }).check();
      for (let j = 0; j < 3; j++) await button('Increase Black Sesame', custom).click();
      assert(await button('Increase Peanut', custom).isDisabled(), 'Included fillings limit');
      await custom.getByRole('checkbox', { name: /Jasmine Tea Jelly/ }).check();
      await custom.getByText('Rp28.000', { exact: true }).waitFor();
      const footer = await add.boundingBox();
      assert(footer && footer.y >= 0 && footer.y + footer.height <= height, `${width}: customizer footer stays visible`);
      assert(await custom.locator('[data-dialog-body]').evaluate(el => el.scrollWidth === el.clientWidth), `${width}: customizer has no horizontal scroll`);
      await saveShot(`pos-customizer-after-${width}`);
      if (width !== 390) {
        await page.keyboard.press('Escape');
        await custom.waitFor({ state: 'hidden' });
        assert(await bowl.evaluate(el => el === document.activeElement), `${width}: focus returns to product`);
      } else {
        await add.click();
        await button(/^Current order/).click();
        await order.getByText(/Jasmine Milk Tea/).waitFor();
        await checkQris('Rp32.400');
        await saveShot('pos-qris-after-390');
        await button('Edit Tangyuan Bowl', order).click();
        const edit = dialog('Edit Tangyuan Bowl');
        assert(await edit.getByRole('radio', { name: 'Jasmine Milk Tea', exact: true }).isChecked(), 'Edit restores broth');
        await button('Cancel', edit).click();
        assert(await button('Edit Tangyuan Bowl', order).evaluate(el => el === document.activeElement), 'Nested modal restores focus to the order');
        await button('Back to menu', order).click();
        assert(await button(/^Current order/).evaluate(el => el === document.activeElement), 'Order sheet returns focus to its opener');
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    const receipt = page.getByRole('complementary', { name: 'Current order' });
    await receipt.getByText('Tax (8%)', { exact: true }).waitFor();
    assert(!await page.getByText(/I matched Rp0/).count(), 'Never offer zero-amount confirmation');
    const search = page.getByRole('searchbox', { name: 'Search menu' });
    await button('Soy Drinks').click();
    assert(await bowl.count() === 0, 'Category filter');
    await button('All').click();
    await search.fill('missing'); await page.getByText('No matching products', { exact: true }).waitFor();
    await search.fill('');
    await button(/^Classic Soy Milk/).click(); await button('Add to bag', dialog('Customize Classic Soy Milk')).click();
    await button('Remove Classic Soy Milk', receipt).click();
    assert(!await receipt.getByText('Classic Soy Milk', { exact: true }).count(), 'Remove item');
    const name = receipt.getByRole('textbox', { name: 'Customer name' });
    const phone = receipt.getByRole('textbox', { name: 'WhatsApp number' });
    await phone.fill('invalid'); await phone.press('Tab');
    await receipt.getByRole('alert').filter({ hasText: 'Enter a valid Indonesian WhatsApp number.' }).waitFor();
    await name.fill('Fixture Customer'); await phone.fill('+62 812 3456 7890');
    const payment = receipt.getByRole('checkbox', { name: /I matched/ });
    await payment.check();
    await button('Increase Tangyuan Bowl', receipt).click();
    assert(!await payment.isChecked(), 'Quantity change invalidates payment confirmation');
    await button('Edit Tangyuan Bowl', receipt).click();
    const edit = dialog('Edit Tangyuan Bowl');
    await edit.getByRole('radio', { name: 'Soy Milk', exact: true }).check();
    await edit.getByRole('checkbox', { name: /QQ Ball/ }).check();
    await button('Save item', edit).click();
    await receipt.getByText(/Soy Milk.*Jasmine Tea Jelly, QQ Ball/).waitFor();
    await receipt.getByRole('checkbox', { name: /I matched Rp71\.280/ }).check();
    await checkQris('Rp71.280');
    await saveShot('pos-order-after-1440');
    await button('Create order', receipt).dblclick();
    await receipt.getByRole('alert').filter({ hasText: 'Order not confirmed' }).waitFor();
    assert(await qris.count() === 0, 'Do not show a code while the previous submission is unconfirmed');
    assert(writes.length === 1 && await name.isDisabled(), 'Uncertain response prevents duplicate clicks and locks the order');
    await button('Retry order submission', receipt).click();
    await page.getByText('Order A001 created', { exact: true }).waitFor();
    assert(await qris.count() === 0, 'Do not show the QRIS code on an empty order');
    assert(writes.length === 2 && JSON.stringify(writes[0]) === JSON.stringify(writes[1]), 'Retry reuses the same request key and payload');
    assert(writes[1].verifiedTotal === 71280 && writes[1].items.length === 1 && writes[1].items[0].quantity === 2 && writes[1].items[0].selection.brothId === 'soy', 'Server request has the right selections, quantity, and total');
    const touch = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    try {
      await touch.route('**/api/**', routeFixture);
      const mobile = await touch.newPage();
      await mobile.goto('http://localhost:3002/pos');
      const dock = button(/^Current order/, mobile);
      await dock.tap();
      const sheet = mobile.getByRole('dialog', { name: 'Current order' });
      await button('Back to menu', sheet).tap();
      await sheet.waitFor({ state: 'hidden' });
      assert(await dock.evaluate(el => el === document.activeElement), 'Touch close returns focus to the order dock');
    } finally {
      await touch.close();
    }
    assert(errors.length === 0, errors.join('\n'));
    return 'POS passed at 390, 768, 1440, and 1920px: browsing, sold-out, customization, totals, nested focus, cart edit/remove, customer validation, QRIS, submission failure and identical retry.';
  } finally {
    page.off('pageerror', onError);
    await page.unroute('**/api/**', routeFixture);
  }
}
