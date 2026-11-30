export interface Shop { id: string; name: string; currency: 'MUR'; timezone: '+04:00'; }
export interface Account { platformAdmin: boolean; shops: Shop[]; }
export interface Member { userId: string; }
export interface MenuItem { id: string; name: string; price: string; active: boolean; version: number; }
export interface BasketLine { item: MenuItem; quantity: number; }
export interface SaleWrite {
  requestId: string;
  lines: { itemId: string; quantity: number; version: number }[];
}
export interface Sale {
  id: string; createdAt: string; total: string; status: 'COMPLETED' | 'VOIDED';
  lines: { itemId: string; name: string; unitPrice: string; quantity: number; lineTotal: string }[];
  voidReason: string | null; voidedAt: string | null;
}
export interface Day { date: string; total: string; completedCount: number; sales: Sale[]; }

export function cents(price: string): number {
  if (!/^\d+\.\d{2}$/.test(price)) throw new Error('Invalid price received from server.');
  const [whole, fraction] = price.split('.');
  const value = Number(whole) * 100 + Number(fraction);
  if (!Number.isSafeInteger(value)) throw new Error('Price exceeds supported precision.');
  return value;
}

export function basketTotal(lines: BasketLine[]): string {
  const total = lines.reduce((sum, line) => sum + cents(line.item.price) * line.quantity, 0);
  if (!Number.isSafeInteger(total)) throw new Error('Basket exceeds supported precision.');
  return `${Math.floor(total / 100)}.${String(total % 100).padStart(2, '0')}`;
}
