import { test, expect, BrowserContext, Page } from '@playwright/test';

interface FixtureItem { id: string; name: string; price: string; active: boolean; version: number; }
interface FixtureSale {
  id: string; createdAt: string; total: string; status: string;
  lines: { itemId: string; name: string; unitPrice: string; quantity: number; lineTotal: string }[];
  voidReason: string | null; voidedAt: string | null;
}
interface FixtureShop { id: string; name: string; currency: 'MUR'; timezone: '+04:00'; }
const initialShop: FixtureShop = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', name: 'Test coffee shop', currency: 'MUR', timezone: '+04:00' };

function state() {
  return {
    items: [{ id: '11111111-1111-1111-1111-111111111111', name: 'Coffee', price: '10.10', active: true, version: 0 }] as FixtureItem[],
    sales: [] as FixtureSale[],
    requests: new Map<string, FixtureSale>(),
    loseSaveResponse: false,
    unavailable: false,
    rejectSessionOnce: false,
    userId: '22222222-2222-2222-2222-222222222222',
    isAdmin: false,
    shops: [initialShop] as FixtureShop[],
    allShops: [initialShop] as FixtureShop[],
    members: new Map<string, string[]>(),
    savedShopIds: [] as string[],
    otherShopMenu: null as FixtureItem[] | null,
  };
}

async function fixtures(context: BrowserContext, data: ReturnType<typeof state>) {
  await context.route('**/api/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let response: unknown;
    if (path === '/api/config') {
      response = { supabaseUrl: 'http://127.0.0.1:4200', supabasePublishableKey: 'test-publishable-key' };
    } else if (path === '/api/account') {
      response = { platformAdmin: data.isAdmin, shops: data.shops };
    } else if (path === '/api/admin/shops' && request.method() === 'GET') {
      response = data.allShops;
    } else if (path === '/api/admin/shops' && request.method() === 'POST') {
      const shop: FixtureShop = { id: crypto.randomUUID(), name: request.postDataJSON().name, currency: 'MUR', timezone: '+04:00' };
      data.allShops.push(shop);
      response = shop;
    } else if (/^\/api\/admin\/shops\/[^/]+$/.test(path) && request.method() === 'PUT') {
      const shop = data.allShops.find(s => s.id === path.split('/')[4])!;
      shop.name = request.postDataJSON().name;
      response = shop;
    } else if (/^\/api\/admin\/shops\/[^/]+\/members/.test(path)) {
      const shopId = path.split('/')[4];
      const members = data.members.get(shopId) ?? [];
      if (request.method() === 'POST') members.push(request.postDataJSON().userId);
      if (request.method() === 'DELETE') {
        const index = members.indexOf(path.split('/')[6]);
        if (index >= 0) members.splice(index, 1);
      }
      data.members.set(shopId, members);
      response = request.method() === 'POST' ? { userId: members[members.length - 1] } :
        request.method() === 'DELETE' ? null : members.map(userId => ({ userId }));
    } else if (path === '/api/menu' && request.method() === 'GET') {
      response = data.otherShopMenu && request.headers()['x-shop-id'] !== initialShop.id ? data.otherShopMenu : data.items;
    } else if (path.startsWith('/api/menu') && request.method() !== 'GET') {
      const input = request.postDataJSON();
      const id = path.split('/')[3];
      const item = id ? data.items.find(i => i.id === id)! : { id: crypto.randomUUID(), version: -1 };
      const updated = { ...item, ...input, price: Number(input.price).toFixed(2), version: item.version + 1 };
      if (id) data.items = data.items.map(i => i.id === id ? updated : i);
      else data.items.push(updated);
      response = updated;
    } else if (path === '/api/sales' && request.method() === 'POST') {
      data.savedShopIds.push(request.headers()['x-shop-id']);
      if (data.rejectSessionOnce) {
        data.rejectSessionOnce = false;
        await route.fulfill({ status: 401 });
        return;
      }
      const input = request.postDataJSON();
      let sale = data.requests.get(input.requestId);
      if (!sale) {
        const lines = input.lines.map((line: { itemId: string; quantity: number }) => {
          const item = data.items.find(i => i.id === line.itemId)!;
          return { itemId: item.id, name: item.name, unitPrice: item.price, quantity: line.quantity,
            lineTotal: (Math.round(Number(item.price) * 100) * line.quantity / 100).toFixed(2) };
        });
        sale = { id: crypto.randomUUID(), createdAt: new Date().toISOString(),
          total: (lines.reduce((sum: number, l: { lineTotal: string }) => sum + Math.round(Number(l.lineTotal) * 100), 0) / 100).toFixed(2),
          status: 'COMPLETED', lines, voidReason: null, voidedAt: null };
        data.sales.push(sale);
        data.requests.set(input.requestId, sale);
      }
      if (data.loseSaveResponse) {
        data.loseSaveResponse = false;
        await route.abort('connectionfailed');
        return;
      }
      response = sale;
    } else if (path.endsWith('/void')) {
      const sale = data.sales.find(s => s.id === path.split('/')[3])!;
      sale.status = 'VOIDED';
      sale.voidReason = request.postDataJSON().reason;
      sale.voidedAt = new Date().toISOString();
      response = sale;
    } else if (path === '/api/sales') {
      if (data.unavailable) {
        await route.fulfill({ status: 503, json: { code: 'DATABASE_UNAVAILABLE', message: 'Sales are unavailable.' } });
        return;
      }
      const completed = data.sales.filter(s => s.status === 'COMPLETED');
      response = { date: '2026-11-28', total: (completed.reduce((sum, s) => sum + Math.round(Number(s.total) * 100), 0) / 100).toFixed(2),
        completedCount: completed.length, sales: data.sales };
    } else {
      await route.fulfill({ status: 404, json: { message: 'Unknown fixture request' } });
      return;
    }
    await route.fulfill({ json: response });
  });
  await context.route('**/auth/v1/**', async route => {
    const payload = Buffer.from(JSON.stringify({
      sub: data.userId,
      aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600,
    })).toString('base64url');
    await route.fulfill({ json: {
      access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.fixture`,
      refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 3600,
      user: { id: data.userId, email: 'owner@example.test',
        aud: 'authenticated', app_metadata: {}, user_metadata: {} },
    } });
  });
}

async function login(page: Page) {
  await page.goto('/');
  await page.getByLabel('Email', { exact: true }).fill('owner@example.test');
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'What did you sell?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Coffee MUR 10.10' })).toBeEnabled();
}

test('mobile sale follows the owner to a laptop, retains snapshots, and can be voided', async ({ browser }) => {
  const data = state();
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const laptop = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  await fixtures(mobile, data);
  await fixtures(laptop, data);
  const phone = await mobile.newPage();
  await login(phone);
  await phone.getByRole('button', { name: 'Coffee MUR 10.10' }).click();
  await phone.getByRole('button', { name: 'Increase Coffee' }).click();
  await phone.getByRole('button', { name: 'Save sale', exact: true }).click();
  await expect(phone.getByRole('status').filter({ hasText: 'Sale saved' })).toContainText('Sale saved: MUR 20.20');
  expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  const desktop = await laptop.newPage();
  await login(desktop);
  await desktop.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(desktop.getByRole('heading', { name: 'MUR 20.20' })).toBeVisible();
  await desktop.getByRole('button', { name: 'Menu', exact: true }).click();
  await desktop.getByRole('button', { name: 'Edit Coffee', exact: true }).click();
  await desktop.getByLabel('Price (MUR)', { exact: true }).fill('99.99');
  await desktop.getByRole('button', { name: 'Save item', exact: true }).click();
  await expect(desktop.getByRole('status').filter({ hasText: 'Menu saved' })).toBeVisible();
  await desktop.getByRole('button', { name: 'Today', exact: true }).click();
  await desktop.getByText('View items and details').click();
  await expect(desktop.getByText('2 × Coffee · MUR 10.10 each · MUR 20.20')).toBeVisible();
  await desktop.getByRole('button', { name: 'Void sale', exact: true }).click();
  await desktop.getByLabel('Reason', { exact: true }).fill('Entered twice in paper book');
  await desktop.getByRole('button', { name: 'Confirm void', exact: true }).click();
  await expect(desktop.getByRole('heading', { name: 'MUR 0.00' })).toBeVisible();
  await phone.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(phone.getByText('VOIDED', { exact: true })).toBeVisible();
  await mobile.close();
  await laptop.close();
});

test('lost response retries the same sale, and unavailable history is not zero sales', async ({ page, context }) => {
  const data = state();
  await fixtures(context, data);
  await login(page);
  await page.getByRole('button', { name: 'Coffee MUR 10.10' }).click();
  data.loseSaveResponse = true;
  await page.getByRole('button', { name: 'Save sale', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Retry same save' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Increase Coffee' })).toBeDisabled();
  expect(data.sales).toHaveLength(1);
  await page.getByRole('button', { name: 'Retry same save' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Sale saved' })).toBeVisible();
  expect(data.sales).toHaveLength(1);
  data.unavailable = true;
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Sales are unavailable');
  await expect(page.getByText('No sales recorded today.')).not.toBeVisible();
});

test('reauthentication preserves an unconfirmed basket and its save identifier', async ({ page, context }) => {
  const data = state();
  await fixtures(context, data);
  await login(page);
  await page.getByRole('button', { name: 'Coffee MUR 10.10' }).click();
  data.rejectSessionOnce = true;
  await page.getByRole('button', { name: 'Save sale', exact: true }).click();
  await expect(page.getByText('An unconfirmed sale is retained on this page.', { exact: false })).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Retry same save' })).toBeEnabled();
  await page.getByRole('button', { name: 'Retry same save' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Sale saved' })).toContainText('Sale saved: MUR 10.10');
  expect(data.sales).toHaveLength(1);
});

test('signing in as another account clears the previous account unconfirmed basket', async ({ page, context }) => {
  const data = state();
  await fixtures(context, data);
  await login(page);
  await page.getByRole('button', { name: 'Coffee MUR 10.10' }).click();
  data.rejectSessionOnce = true;
  await page.getByRole('button', { name: 'Save sale', exact: true }).click();
  await expect(page.getByText('An unconfirmed sale is retained on this page.', { exact: false })).toBeVisible();
  data.userId = '33333333-3333-3333-3333-333333333333';
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save sale', exact: true })).toBeDisabled();
  await expect(page.getByText('No items yet. Tap a menu item to start.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry same save' })).not.toBeVisible();
});

test('platform admin without membership creates a shop and manages members', async ({ page, context }) => {
  const data = state();
  data.isAdmin = true;
  data.shops = [];
  data.allShops = [];
  await fixtures(context, data);
  await page.goto('/');
  await page.getByLabel('Email', { exact: true }).fill('owner@example.test');
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('This account is not assigned to a shop.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Admin', exact: true }).click();
  await page.getByLabel('Shop name', { exact: true }).fill('Port Louis');
  await page.getByRole('button', { name: 'Save shop', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Members of Port Louis' })).toBeVisible();
  const user = '12345678-1234-1234-1234-123456789abc';
  await page.getByLabel('User UUID').fill(user);
  await page.getByRole('button', { name: 'Add member' }).click();
  await expect(page.getByText(user, { exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByText('No members assigned.')).toBeVisible();
});

test('multi-shop selection protects baskets and binds retries to the original shop', async ({ page, context }) => {
  const data = state();
  const second: FixtureShop = { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', name: 'Second location', currency: 'MUR', timezone: '+04:00' };
  data.shops = [initialShop, second];
  data.otherShopMenu = [{ id: 'cccccccc-cccc-cccc-cccc-cccccccccccc', name: 'Tea', price: '12.00', active: true, version: 0 }];
  await fixtures(context, data);
  await page.goto('/');
  await page.getByLabel('Email', { exact: true }).fill('owner@example.test');
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Test coffee shop', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Coffee MUR 10.10' })).toBeEnabled();
  await page.getByRole('button', { name: 'Coffee MUR 10.10' }).click();
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Second location', exact: true }).click();
  await expect(page.getByLabel('Quantity of Coffee')).toHaveText('1');
  data.loseSaveResponse = true;
  await page.getByRole('button', { name: 'Save sale', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Second location', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Retry same save' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Sale saved' })).toBeVisible();
  expect(data.savedShopIds).toEqual([initialShop.id, initialShop.id]);
  await page.getByRole('button', { name: 'Second location', exact: true }).click();
  await expect(page.getByText('Active shop: Second location')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tea MUR 12.00' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Coffee MUR 10.10' })).not.toBeVisible();
});

test('screen changes preserve basket and menu form drafts', async ({ page, context }) => {
  const data = state();
  await fixtures(context, data);
  await login(page);
  await page.getByRole('button', { name: 'Coffee MUR 10.10' }).click();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByLabel('Item name').fill('Draft item');
  await page.getByLabel('Price (MUR)').fill('12.34');
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.getByRole('button', { name: 'Sell', exact: true }).click();
  await expect(page.getByLabel('Quantity of Coffee')).toHaveText('1');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByLabel('Item name')).toHaveValue('Draft item');
  await expect(page.getByLabel('Price (MUR)')).toHaveValue('12.34');
});
