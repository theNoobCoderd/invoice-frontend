import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { createClient, SupabaseClient, Session } from '@supabase/supabase-js';

@Injectable({ providedIn: 'root' })
export class Auth {
  readonly session = signal<Session | null>(null);
  private client?: SupabaseClient;

  constructor(private http: HttpClient) {}

  async initialize(): Promise<void> {
    const config = await firstValueFrom(this.http.get<{
      supabaseUrl: string; supabasePublishableKey: string;
    }>('/api/config'));
    this.client = createClient(config.supabaseUrl, config.supabasePublishableKey);
    this.client.auth.onAuthStateChange((_event, session) => this.session.set(session));
    const { data, error } = await this.client.auth.getSession();
    if (error) throw error;
    this.session.set(data.session);
  }

  async login(email: string, password: string): Promise<void> {
    if (!this.client) throw new Error('Sign-in is unavailable. Reload to retry setup.');
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    this.session.set(data.session);
  }

  async logout(): Promise<void> {
    if (!this.client) throw new Error('Sign-in is unavailable.');
    const { error } = await this.client.auth.signOut({ scope: 'local' });
    if (error) throw error;
    this.session.set(null);
  }

  async token(): Promise<string> {
    if (!this.client) throw new Error('Sign-in is unavailable.');
    const { data, error } = await this.client.auth.getSession();
    if (error) throw error;
    if (!data.session) throw new Error('Please sign in again. Your basket has not been saved.');
    return data.session.access_token;
  }

  requireLogin(): void {
    this.session.set(null);
  }
}
