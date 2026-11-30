import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SalesState } from '../sales-state';

@Component({
  selector: 'app-admin',
  imports: [FormsModule],
  templateUrl: './admin.html',
  styleUrl: './admin.css',
})
export class AdminComponent {
  constructor(readonly state: SalesState) {}
}
