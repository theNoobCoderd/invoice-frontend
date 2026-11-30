import { Component, HostListener, OnInit, computed, effect, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Auth } from './auth';
import { SalesApi } from './sales-api';
import { BasketLine, Day, Member, MenuItem, Sale, SaleWrite, Shop, basketTotal } from './models';

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  readonly screen = signal<'sell' | 'today' | 'menu' | 'admin'>('sell');
  readonly shop = signal<Shop | null>(null);
  readonly shops = signal<Shop[]>([]);
  readonly platformAdmin = signal(false);
  readonly accountLoaded = signal(false);
  readonly adminShops = signal<Shop[] | null>(null);
  readonly adminShop = signal<Shop | null>(null);
  readonly members = signal<Member[] | null>(null);
  readonly items = signal<MenuItem[]>([]);
  readonly menuLoaded = signal(false);
  readonly day = signal<Day | null>(null);
  readonly basket = signal<BasketLine[]>([]);
  readonly total = computed(() => basketTotal(this.basket()));
  readonly available = computed(() => this.items().filter(item => item.active));
  readonly busy = signal(false);
  readonly starting = signal(true);
  readonly error = signal('');
  readonly notice = signal('');
  readonly pending = signal<SaleWrite | null>(null);
  readonly pendingShop = signal<string | null>(null);
  readonly stale = signal(false);
  readonly voidTarget = signal<Sale | null>(null);
  readonly editItem = signal<MenuItem | null>(null);
  email = '';
  password = '';
  itemName = '';
  itemPrice = '';
  itemActive = true;
  voidReason = '';
  shopName = '';
  memberUuid = '';
  editingShop = false;
  private accountId: string | null = null;
  private basketOwner: string | null = null;

  constructor(readonly auth: Auth, private api: SalesApi) {
    effect(() => {
      const id = this.auth.session()?.user.id ?? null;
      if (id !== this.accountId) {
        if (this.basketOwner && id && this.basketOwner !== id) {
          this.basket.set([]);
          this.pending.set(null);
          this.pendingShop.set(null);
          this.stale.set(false);
        }
        if (id) this.basketOwner = id;
        this.accountId = id;
        if (!this.pending()) this.shop.set(null);
        this.shops.set([]);
        this.accountLoaded.set(false);
        this.platformAdmin.set(false);
        this.adminShops.set(null);
        this.adminShop.set(null);
        this.members.set(null);
        this.items.set([]);
        this.menuLoaded.set(false);
        this.day.set(null);
        if (id) void this.refresh();
      }
    });
  }

  async ngOnInit() {
    try { await this.auth.initialize(); }
    catch (error) { this.showError(error); }
    finally { this.starting.set(false); }
  }

  @HostListener('window:focus')
  onFocus() {
    if (this.auth.session() && !this.busy()) void this.refresh();
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent) {
    if (this.basket().length || this.pending()) {
      event.preventDefault();
    }
  }

  async login() {
    await this.run(async () => {
      await this.auth.login(this.email.trim(), this.password);
      this.password = '';
    });
    if (this.auth.session()) await this.refresh();
  }

  async logout() {
    if (this.pending()) {
      this.error.set('Resolve the pending save before signing out.');
      return;
    }
    if (this.basket().length && !window.confirm('Discard the unsaved basket and sign out?')) return;
    await this.run(async () => {
      await this.auth.logout();
      this.basket.set([]);
      this.basketOwner = null;
      this.stale.set(false);
      this.editItem.set(null);
      this.voidTarget.set(null);
    });
  }

  async navigate(screen: 'sell' | 'today' | 'menu' | 'admin') {
    if (this.busy()) return;
    this.screen.set(screen);
    this.notice.set('');
    await this.refresh();
  }

  async refresh() {
    if (this.busy()) return;
    await this.run(async () => {
      const account = await this.api.account();
      this.accountLoaded.set(true);
      this.platformAdmin.set(account.platformAdmin);
      this.shops.set(account.shops);
      const current = this.shop();
      if (!current && this.pendingShop()) {
        this.shop.set(account.shops.find(shop => shop.id === this.pendingShop()) ?? null);
      } else if (!current && account.shops.length === 1) this.shop.set(account.shops[0]);
      else if (current) {
        const updated = account.shops.find(shop => shop.id === current.id);
        if (updated) this.shop.set(updated);
        else {
          if (!this.pending() && !this.basket().length) this.shop.set(null);
          this.items.set([]);
          this.day.set(null);
          this.menuLoaded.set(false);
          this.error.set('Your access to the selected shop was removed.');
        }
      }
      if (this.screen() === 'admin') {
        if (!account.platformAdmin) throw new Error('Platform administrator access required.');
        this.adminShops.set(null);
        const all = await this.api.adminShops();
        this.adminShops.set(all);
        const selected = this.adminShop();
        if (selected) {
          this.adminShop.set(all.find(s => s.id === selected.id) ?? null);
          this.members.set(null);
          if (this.adminShop()) this.members.set(await this.api.members(selected.id));
        }
        return;
      }
      const shop = this.shop();
      if (!shop) return;
      if (this.screen() === 'today') {
        this.day.set(null);
        this.day.set(await this.api.day(shop.id));
      } else {
        this.menuLoaded.set(false);
        const menu = await this.api.menu(shop.id);
        this.items.set(menu);
        this.menuLoaded.set(true);
        if (!this.pending() && this.basket().some(line => {
          const current = menu.find(item => item.id === line.item.id);
          return !current?.active || current.version !== line.item.version;
        })) this.stale.set(true);
      }

    });
  }

  async selectShop(id: string) {
    if (this.busy() || id === this.shop()?.id) return;
    if (this.pending()) {
      this.error.set('Resolve the unconfirmed save before switching shops.');
      return;
    }
    if (this.basket().length && !window.confirm('Discard the unsaved basket and switch shops?')) return;
    const selected = this.shops().find(shop => shop.id === id);
    if (!selected) return;
    this.basket.set([]);
    this.stale.set(false);
    this.items.set([]);
    this.day.set(null);
    this.menuLoaded.set(false);
    this.voidTarget.set(null);
    this.cancelEdit();
    this.shop.set(selected);
    this.screen.set('sell');
    await this.refresh();
  }

  add(item: MenuItem) {
    if (this.busy() || this.pending() || this.stale() || !this.menuLoaded()) return;
    const lines = this.basket();
    const existing = lines.find(line => line.item.id === item.id);
    if (!existing && lines.length >= 100) {
      this.error.set('A sale can contain up to 100 different items.');
      return;
    }
    if (existing) this.quantity(item.id, 1);
    else this.basket.set([...lines, { item, quantity: 1 }]);
    this.notice.set('');
  }

  quantity(id: string, delta: number) {
    if (this.busy() || this.pending() || this.stale()) return;
    this.basket.set(this.basket().map(line => line.item.id === id
      ? { ...line, quantity: Math.min(999, line.quantity + delta) } : line)
      .filter(line => line.quantity > 0));
  }

  clear() {
    if (!this.busy() && !this.pending()) {
      this.basket.set([]);
      this.stale.set(false);
    }
  }

  async reviewPrices() {
    if (this.pending()) return;
    await this.refresh();
    if (!this.menuLoaded() || this.error()) return;
    const reviewed: BasketLine[] = [];
    for (const line of this.basket()) {
      const current = this.items().find(item => item.id === line.item.id && item.active);
      if (current) reviewed.push({ item: current, quantity: line.quantity });
    }
    this.basket.set(reviewed);
    this.stale.set(false);
    this.notice.set('Basket updated to current prices; unavailable items removed. Review before saving.');
  }

  async save() {
    const shopId = this.pendingShop() ?? this.shop()?.id;
    if (this.busy() || this.stale() || !this.basket().length || !shopId) return;
    const input = this.pending() ?? {
      requestId: crypto.randomUUID(),
      lines: this.basket().map(line => ({
        itemId: line.item.id, quantity: line.quantity, version: line.item.version,
      })),
    };
    this.pending.set(input);
    this.pendingShop.set(shopId);
    await this.run(async () => {
      try {
        const saved = await this.api.save(input, shopId);
        this.basket.set([]);
        this.pending.set(null);
        this.pendingShop.set(null);
        this.stale.set(false);
        this.notice.set(saved.status === 'VOIDED'
          ? 'This sale was already saved and subsequently voided. See Today.'
          : `Sale saved: ${this.money(saved.total)}.`);
      } catch (error) {
        // Only business rejections confirm that this payload did not create a sale.
        if (error instanceof HttpErrorResponse && [400, 404, 409].includes(error.status)) {
          if (error.error?.code !== 'REQUEST_REUSED') {
            this.pending.set(null);
            this.pendingShop.set(null);
            if (error.error?.code === 'STALE_MENU') this.stale.set(true);
          }
        }
        throw error;
      }
    });
  }

  edit(item: MenuItem) {
    this.editItem.set(item);
    this.itemName = item.name;
    this.itemPrice = item.price;
    this.itemActive = item.active;
  }

  cancelEdit() {
    this.editItem.set(null);
    this.itemName = '';
    this.itemPrice = '';
    this.itemActive = true;
  }

  async saveItem() {
    const shop = this.shop();
    if (!shop) return;
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(this.itemPrice) || Number(this.itemPrice) <= 0) {
      this.error.set('Enter a positive MUR price with up to two decimal places.');
      return;
    }
    await this.run(async () => {
      await this.api.item(shop.id, {
        name: this.itemName.trim(), price: this.itemPrice, active: this.itemActive,
        version: this.editItem()?.version ?? 0,
      }, this.editItem()?.id);
      this.cancelEdit();
      this.menuLoaded.set(false);
      this.items.set(await this.api.menu(shop.id));
      this.menuLoaded.set(true);
      this.notice.set('Menu saved. Existing sales are unchanged.');
    });
  }

  startVoid(sale: Sale) {
    this.voidTarget.set(sale);
    this.voidReason = '';
  }

  async confirmVoid() {
    const target = this.voidTarget();
    const shop = this.shop();
    if (!target || !shop || !this.voidReason.trim()) return;
    await this.run(async () => {
      await this.api.voidSale(shop.id, target.id, this.voidReason.trim());
      this.voidTarget.set(null);
      this.day.set(null);
      this.day.set(await this.api.day(shop.id));
      this.notice.set('Sale voided. Its history is retained.');
    });
  }

  async selectAdminShop(shop: Shop) {
    if (this.busy()) return;
    this.adminShop.set(shop);
    this.members.set(null);
    this.editingShop = false;
    this.shopName = '';
    await this.run(async () => this.members.set(await this.api.members(shop.id)));
  }

  async editShop(shop: Shop) {
    await this.selectAdminShop(shop);
    this.editingShop = true;
    this.shopName = shop.name;
  }

  newShop() {
    this.editingShop = false;
    this.shopName = '';
  }

  async saveShop() {
    const name = this.shopName.trim();
    if (!name) return;
    await this.run(async () => {
      if (this.editingShop && this.adminShop()) {
        const saved = await this.api.renameShop(this.adminShop()!.id, name);
        this.adminShop.set(saved);
      } else {
        const saved = await this.api.createShop(name);
        this.adminShop.set(saved);
      }
      this.shopName = '';
      this.editingShop = false;
      this.adminShops.set(null);
      this.adminShops.set(await this.api.adminShops());
      this.members.set(null);
      this.members.set(await this.api.members(this.adminShop()!.id));
      this.notice.set('Shop saved.');
    });
  }

  async addMember() {
    const shop = this.adminShop();
    const uuid = this.memberUuid.trim();
    if (!shop || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uuid)) {
      this.error.set('Enter a valid Supabase user UUID.');
      return;
    }
    await this.run(async () => {
      await this.api.addMember(shop.id, uuid);
      this.memberUuid = '';
      this.members.set(null);
      this.members.set(await this.api.members(shop.id));
      this.notice.set('Membership added. The account UUID was not verified.');
    });
  }

  async removeMember(userId: string) {
    const shop = this.adminShop();
    if (!shop || !window.confirm(`Remove ${userId} from ${shop.name}? Their account and past sales remain.`)) return;
    await this.run(async () => {
      await this.api.removeMember(shop.id, userId);
      this.members.set(null);
      this.members.set(await this.api.members(shop.id));
      this.notice.set('Membership removed.');
    });
  }

  money(amount: string) {
    return `MUR ${Number(amount).toLocaleString('en-MU', {
      minimumFractionDigits: 2, maximumFractionDigits: 2,
    })}`;
  }

  time(instant: string) {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Etc/GMT-4', hour: '2-digit', minute: '2-digit',
    }).format(new Date(instant));
  }

  private async run(action: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try { await action(); }
    catch (error) { this.showError(error); }
    finally { this.busy.set(false); }
  }

  private showError(error: unknown) {
    if (error instanceof HttpErrorResponse) {
      this.error.set(error.error?.message ?? (error.status === 401
        ? 'Your session is not authorized. Sign in again; your basket is not saved.'
        : 'Cannot confirm the request. Check your connection and retry.'));
    } else {
      this.error.set(error instanceof Error ? error.message : 'Unexpected error. Please reload and retry.');
    }
  }
}
