import { Component } from '@angular/core';
import { SalesState } from '../sales-state';

@Component({
  selector: 'app-sell',
  templateUrl: './sell.html',
  styleUrl: './sell.css',
})
export class SellComponent {
  constructor(readonly state: SalesState) {}
}
