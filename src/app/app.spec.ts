import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { App } from './app';
import { Auth } from './auth';
import { SalesApi } from './sales-api';
import { SalesState } from './sales-state';
import { basketTotal, cents, MenuItem } from './models';

describe('Sales book', () => {
  const item: MenuItem = { id: 'coffee', name: 'Coffee', price: '10.10', active: true, version: 0 };
  let app: SalesState;
  let api: jasmine.SpyObj<SalesApi>;

  beforeEach(() => {
    api = jasmine.createSpyObj<SalesApi>('SalesApi', ['save', 'menu', 'account', 'day', 'item', 'voidSale']);
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        { provide: Auth, useValue: { session: signal(null), initialize: async () => {} } },
        { provide: SalesApi, useValue: api },
      ],
    });
    app = TestBed.createComponent(App).componentInstance.state;
    app.menuLoaded.set(true);
    app.shop.set({ id: 'shop', name: 'Test', currency: 'MUR', timezone: '+04:00' });
    api.account.and.resolveTo({ platformAdmin: false, shops: [app.shop()!] });
  });

  it('uses exact integer cents for quantities and decimal prices', () => {
    expect(basketTotal([{ item, quantity: 3 }])).toBe('30.30');
    expect(cents('0.10') + cents('0.20')).toBe(30);
    expect(() => cents('1.001')).toThrow();
  });

  it('combines items and removes zero quantities', () => {
    app.add(item);
    app.add(item);
    expect(app.total()).toBe('20.20');
    app.quantity(item.id, -1);
    app.quantity(item.id, -1);
    expect(app.basket()).toEqual([]);
  });

  it('preserves basket and request identity after an ambiguous failure', async () => {
    app.add(item);
    api.save.and.rejectWith(new HttpErrorResponse({ status: 0 }));
    await app.save();
    const request = app.pending();
    app.quantity(item.id, 1);
    expect(app.basket()[0].quantity).toBe(1);
    await app.save();
    expect(api.save.calls.argsFor(0)[0]).toBe(request!);
    expect(api.save.calls.argsFor(1)[0]).toBe(request!);
    expect(app.notice()).toBe('');
    expect(app.error()).not.toBe('');
  });

  it('requires review after a stale price rejection', async () => {
    app.add(item);
    api.save.and.rejectWith(new HttpErrorResponse({ status: 409, error: { code: 'STALE_MENU', message: 'Menu changed' } }));
    await app.save();
    expect(app.pending()).toBeNull();
    expect(app.stale()).toBeTrue();
    expect(app.basket().length).toBe(1);
  });

  it('updates stale basket prices and removes unavailable items during review', async () => {
    app.add(item);
    app.stale.set(true);
    api.menu.and.resolveTo([{ ...item, price: '12.50', version: 1 }]);
    await app.reviewPrices();
    expect(app.stale()).toBeFalse();
    expect(app.total()).toBe('12.50');
    expect(app.basket()[0].item.version).toBe(1);

    app.stale.set(true);
    api.menu.and.resolveTo([{ ...item, active: false, version: 2 }]);
    await app.reviewPrices();
    expect(app.basket()).toEqual([]);
    expect(app.stale()).toBeFalse();
  });

  it('warns before unloading an unsaved basket', () => {
    const event = jasmine.createSpyObj<BeforeUnloadEvent>('beforeunload', ['preventDefault']);
    app.beforeUnload(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    app.add(item);
    app.beforeUnload(event);
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it('only clears a basket after confirmed persistence', async () => {
    app.add(item);
    api.save.and.resolveTo({ id: 'sale', createdAt: '', total: '10.10', status: 'COMPLETED',
      lines: [], voidReason: null, voidedAt: null });
    await app.save();
    expect(app.basket()).toEqual([]);
    expect(app.pending()).toBeNull();
    expect(app.notice()).toContain('Sale saved');
  });

  it('does not turn unavailable daily data into a zero-sales day', async () => {
    api.day.and.rejectWith(new HttpErrorResponse({ status: 503 }));
    await app.navigate('today');
    expect(app.day()).toBeNull();
    expect(app.error()).not.toBe('');
  });

  it('blocks switching shops while a save is unconfirmed', async () => {
    const first = app.shop()!;
    const second = { ...first, id: 'other', name: 'Other' };
    app.shops.set([first, second]);
    app.add(item);
    api.save.and.rejectWith(new HttpErrorResponse({ status: 0 }));
    await app.save();
    await app.selectShop(second.id);
    expect(app.shop()?.id).toBe(first.id);
    expect(app.pendingShop()).toBe(first.id);
    expect(app.basket().length).toBe(1);
  });

  it('requires confirmation to discard a basket when switching', async () => {
    const first = app.shop()!;
    const second = { ...first, id: 'other', name: 'Other' };
    app.shops.set([first, second]);
    app.add(item);
    spyOn(window, 'confirm').and.returnValue(false);
    await app.selectShop(second.id);
    expect(app.shop()?.id).toBe(first.id);
    expect(app.basket().length).toBe(1);
  });
});
