import { Component, HostListener, OnInit } from '@angular/core';
import { LoginComponent } from './login/login';
import { SellComponent } from './sell/sell';
import { TodayComponent } from './today/today';
import { MenuComponent } from './menu/menu';
import { AdminComponent } from './admin/admin';
import { SalesState } from './sales-state';

@Component({
  selector: 'app-root',
  imports: [LoginComponent, SellComponent, TodayComponent, MenuComponent, AdminComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  constructor(readonly state: SalesState) {}

  ngOnInit() {
    return this.state.initialize();
  }

  @HostListener('window:focus')
  onFocus() {
    this.state.onFocus();
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent) {
    this.state.beforeUnload(event);
  }
}
