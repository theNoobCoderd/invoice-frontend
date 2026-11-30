import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { Auth } from './auth';
import { Account, Day, Member, MenuItem, Sale, SaleWrite, Shop } from './models';

@Injectable({ providedIn: 'root' })
export class SalesApi {
  constructor(private http: HttpClient, private auth: Auth) {}

  private async request<T>(method: string, path: string, body?: unknown, shopId?: string): Promise<T> {
    const token = await this.auth.token();
    try {
      const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
      if (shopId) headers['X-Shop-Id'] = shopId;
      return await firstValueFrom(this.http.request<T>(method, '/api' + path, {
        body, headers,
      }));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) this.auth.requireLogin();
      throw error;
    }
  }

  account() { return this.request<Account>('GET', '/account'); }
  menu(shop: string) { return this.request<MenuItem[]>('GET', '/menu', undefined, shop); }
  day(shop: string) { return this.request<Day>('GET', '/sales', undefined, shop); }
  save(sale: SaleWrite, shop: string) { return this.request<Sale>('POST', '/sales', sale, shop); }
  item(shop: string, input: { name: string; price: string; active: boolean; version: number }, id?: string) {
    return this.request<MenuItem>(id ? 'PUT' : 'POST', id ? `/menu/${id}` : '/menu', input, shop);
  }
  voidSale(shop: string, id: string, reason: string) {
    return this.request<Sale>('POST', `/sales/${id}/void`, { reason }, shop);
  }
  adminShops() { return this.request<Shop[]>('GET', '/admin/shops'); }
  createShop(name: string) { return this.request<Shop>('POST', '/admin/shops', { name }); }
  renameShop(id: string, name: string) { return this.request<Shop>('PUT', `/admin/shops/${id}`, { name }); }
  members(shop: string) { return this.request<Member[]>('GET', `/admin/shops/${shop}/members`); }
  addMember(shop: string, userId: string) {
    return this.request<Member>('POST', `/admin/shops/${shop}/members`, { userId });
  }
  removeMember(shop: string, userId: string) {
    return this.request<void>('DELETE', `/admin/shops/${shop}/members/${userId}`);
  }
}
