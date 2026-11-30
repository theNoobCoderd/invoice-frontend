import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SalesState } from '../sales-state';

@Component({
  selector: 'app-menu',
  imports: [FormsModule],
  templateUrl: './menu.html',
  styleUrl: './menu.css',
})
export class MenuComponent {
  constructor(readonly state: SalesState) {}
}
