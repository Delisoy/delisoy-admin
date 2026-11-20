/* eslint-disable @typescript-eslint/no-unused-expressions -- Playwright MCP evaluates this function expression. */
async page => {
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const choice = (id, name, price = 0) => ({ id, name, price, description: '' });
  const product = { id: 'tang-yuan-soy-bowl', name: 'Tangyuan Bowl', shortName: 'Tangyuan Bowl', category: 'Soy Desserts', description: 'Three handmade tangyuan in soy broth.', price: 26000, image: '/images/products/tangyuan/tang-yuan-bowl.webp', active: true, available: true, sugarLevels: [], defaultSugar: null, iceLevels: [], defaultIce: null, maxToppings: 1, customization: { bases: [], toppings: [choice('jelly', 'Jasmine jelly', 5000)], broths: [choice('soy', 'Soy milk')], includedFillings: { label: 'Choose fillings', requiredTotal: 3, choices: [choice('sesame', 'Black sesame'), choice('peanut', 'Peanut')] } } };
  const catalog = [product, { ...product, id: 'custom-bowl', name: 'Build Your Bowl', price: 0, customization: { bases: [choice('soy-pudding', 'Soy pudding', 24000)], defaultBase: 'soy-pudding', toppings: [] }, maxToppings: 0 }, { ...product, id: 'jasmine', name: 'Jasmine Soy Milk Tea', category: 'Soy Drinks', price: 22000, image: '/images/products/soy-drink/delisoy-jasmine-soy-milk-tea.webp', active: false, available: false }];
  const event = { name: 'Delisoy Campus Bazaar', location: 'Delisoy booth', date: '2026-11-19', pickup: '10:00–16:00 WIB', deadline: '', period: 'Bazar_Open' };
  const errors = [];
  const writes = [];
  let failSave = false;
  const onError = error => errors.push(error.message);
  page.on('pageerror', onError);
  await page.unroute('**/api/**');
  await page.route('**/api/**', async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const success = data => route.fulfill({ json: { data } });
    if (req.method() === 'GET') return success(path === '/api/auth/me' ? { name: 'Fixture Staff', role: 'admin' } : path === '/api/admin/products' ? catalog : path === '/api/event' ? event : []);
    const write = req.postDataJSON();
    writes.push({ path, method: req.method(), write });
    if (path.endsWith('/availability') && req.method() === 'PATCH') {
      product.available = write.available;
      return success({ available: write.available });
    }
    if (failSave) return route.fulfill({ status: 503, json: { error: { message: 'Fixture service unavailable.' } } });
    if (path === `/api/admin/products/${product.id}` && req.method() === 'PUT') {
      Object.assign(product, write);
      return success(write);
    }
    if (path === '/api/admin/products' && req.method() === 'POST') {
      catalog.push({ ...write, available: true });
      return success(write);
    }
    return route.abort();
  });
  const button = (name, within = page) => within.getByRole('button', { name, exact: true });
  const editor = page.getByRole('dialog');
  const close = button('Close dialog', editor);
  const cancel = button('Cancel', editor);
  const input = name => editor.getByLabel(name, { exact: true });
  const edit = button('Edit Tangyuan Bowl');
  const name = input('Product name');
  const save = button('Save changes', editor);
  const closed = async () => { await editor.waitFor({ state: 'hidden' }); assert(await edit.evaluate(el => document.activeElement === el), 'Restore focus to edit trigger'); };
  const open = async () => { await edit.click(); await editor.getByRole('heading', { name: 'Edit Tangyuan Bowl' }).waitFor(); };
  const section = name => editor.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  const backdrop = () => page.mouse.click(4, 4);
  const confirm = editor.getByRole('heading', { name: 'Discard unsaved changes?' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  if (await close.isVisible()) {
    await page.keyboard.press('Escape');
    if (await confirm.isVisible()) await button('Discard changes', editor).click();
  }

  try {
    for (const [w, h] of [[320, 460], [390, 650], [768, 620], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto('http://localhost:3002/products');
      await edit.waitFor();
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.addStyleTag({ content: 'nextjs-portal{display:none}' });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#workspace-content').scrollWidth <= document.querySelector('#workspace-content').clientWidth), `${w}: list must fit`);
      await page.screenshot({ path: `../.playwright-mcp/products-after-${w}.png`, animations: 'disabled' });
      await open();
      const bounds = await close.boundingBox();
      assert(bounds?.width >= 44 && bounds.height >= 44, `${w}: close target`);
      assert(await page.evaluate(() => [document.body, document.querySelector('#workspace-content')].every(el => getComputedStyle(el).overflowY === 'hidden')), `${w}: background is locked`);
      await page.screenshot({ path: `../.playwright-mcp/product-editor-after-${w}.png`, animations: 'disabled' });
      await section('Customization');
      const scroll = editor.locator('[data-dialog-body]');
      assert(await scroll.evaluate(el => el.scrollWidth === el.clientWidth && el.scrollHeight > el.clientHeight), `${w}: one vertical scroller, no horizontal overflow`);
      const footer = await save.boundingBox();
      assert(footer && footer.y >= 0 && footer.y + footer.height <= h, `${w}: footer fully inside the viewport`);
      assert(await save.evaluate(el => { const b = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)); }), `${w}: footer isn't clipped by the dialog`);
      await scroll.evaluate(el => { el.scrollTop = el.scrollHeight; });
      assert(await save.evaluate((el, y) => Math.abs(el.getBoundingClientRect().y - y) < 1, footer.y), `${w}: footer stable`);
      assert(await close.evaluate(el => { const b = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)); }), `${w}: header remains hittable`);
      if (w === 320) await close.press('Enter'); else await close.click();
      await closed();
      assert(await page.evaluate(() => getComputedStyle(document.querySelector('#workspace-content')).overflowY !== 'hidden'), `${w}: restores background scrolling`);
    }

    await open(); await cancel.click(); await closed();
    await open(); await page.keyboard.press('Escape'); await closed();
    await open(); await backdrop(); await closed();
    await open();
    await name.fill('Temporary edit');
    await close.click(); await confirm.waitFor();
    const keep = button('Keep editing', editor);
    assert(await keep.evaluate(el => document.activeElement === el), 'Confirmation focuses the safe action');
    await keep.click();
    assert(await name.inputValue() === 'Temporary edit', 'Keep editing preserves the draft');
    await cancel.click(); await confirm.waitFor();
    await page.keyboard.press('Escape'); await confirm.waitFor({ state: 'hidden' });
    assert(await cancel.evaluate(el => document.activeElement === el), 'Focus restores inside editor on Escape from confirmation');
    await backdrop(); await confirm.waitFor();
    await button('Discard changes', editor).click(); await closed();
    assert(writes.length === 0, 'Closing or discarding must not write');
    await open(); await name.fill('Revert this'); await name.fill(product.name);
    assert(await save.isDisabled(), 'Reverted edits are clean');
    await close.click(); await closed();

    await open();
    await name.fill('x'); assert(await save.isDisabled(), 'Invalid product cannot be submitted');
    await name.fill('Tangyuan Special');
    await section('Customization');
    assert(await input('Required total').evaluate(el => el.readOnly && el.value === '3'), 'Tangyuan requires 3 fillings');
    assert(await input('Require a filling selection').isDisabled(), 'Tangyuan requirement cannot be disabled');
    await button('Add broth', editor).click();
    assert(await save.isDisabled(), 'Blank broth invalidates the draft');
    await editor.getByRole('textbox', { name: 'Option name', exact: true }).fill('Jasmine soy broth');
    await editor.getByRole('combobox', { name: 'Default broth', exact: true }).selectOption({ label: 'Jasmine soy broth' });
    await editor.getByRole('button', { name: /Jasmine jelly.*Rp5.000/ }).click();
    await input('Additional price (Rp)').fill('6500');
    await editor.getByRole('button', { name: /Jasmine jelly.*Rp6.500/ }).click();
    await section('Availability');
    assert(await input('Show on the customer menu and POS').isChecked(), 'Visibility and ordering availability are separate');
    await section('Basic information');
    assert(await name.inputValue() === 'Tangyuan Special', 'Sections preserve field values');
    failSave = true;
    await save.dblclick();
    await editor.getByRole('alert').getByText(/Fixture service unavailable/).waitFor();
    assert(await name.inputValue() === 'Tangyuan Special' && writes.length === 1, 'Failed save keeps the editor and draft, with no duplicate write');
    failSave = false;
    await save.click(); await editor.waitFor({ state: 'hidden' });
    await page.getByText('Tangyuan Special saved.', { exact: true }).waitFor();
    const saved = writes.at(-1).write;
    assert(saved.customization.toppings[0].price === 6500 && saved.customization.includedFillings.requiredTotal === 3 && saved.customization.broths.some(b => b.id === saved.customization.defaultBrothId && b.price === 0), 'Preserves pricing and included option constraints');
    assert(await button('Edit Tangyuan Special').evaluate(el => document.activeElement === el), 'Focus returns after save');
    const availability = page.getByRole('switch', { name: 'Tangyuan Special available' });
    await availability.click(); await page.getByText('Tangyuan Special marked sold out.', { exact: true }).waitFor();
    assert(await availability.getAttribute('aria-checked') === 'false' && product.active, 'Sold out does not alter menu visibility');
    await page.getByText('Priced by selection', { exact: true }).waitFor();
    const search = page.getByRole('searchbox', { name: 'Search products' });
    await search.fill('no-such-product'); await page.getByText('No matching products', { exact: true }).waitFor();
    await search.fill('');
    await button('Add product').click();
    await name.fill('Fixture Soy Drink');
    await button('Add product', editor).click();
    await editor.waitFor({ state: 'hidden' });
    await page.getByRole('heading', { name: 'Fixture Soy Drink', exact: true }).waitFor();
    assert(writes.at(-1).method === 'POST' && !writes.at(-1).write.active, 'New product uses the existing inactive default and create API');
    assert(errors.length === 0, errors.join('\n'));
    return ['320/390/768/1440/1920 layout, one scroller and stable controls', 'Close, Cancel, Escape, backdrop, confirmation, focus restoration', 'Validation, section values, API error recovery, edit/create, availability, pricing'].join('\n');
  } finally { page.off('pageerror', onError); }
}
