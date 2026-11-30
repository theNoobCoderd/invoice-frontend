import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SalesState } from '../sales-state';

@Component({
  selector: 'app-today',
  imports: [FormsModule],
  templateUrl: './today.html',
  styleUrl: './today.css',
})
export class TodayComponent {
  constructor(readonly state: SalesState) {}
}
