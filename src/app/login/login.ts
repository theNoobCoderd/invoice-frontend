import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SalesState } from '../sales-state';

@Component({
  selector: 'app-login',
  imports: [FormsModule],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class LoginComponent {
  constructor(readonly state: SalesState) {}
}
