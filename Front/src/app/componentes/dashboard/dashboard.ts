import { Component } from '@angular/core';
import { Router, RouterModule, RouterOutlet } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterModule, RouterOutlet, CommonModule],
  templateUrl: './dashboard.html',
  styleUrls: ['./dashboard.css'],
})
export class DashboardComponent {
  rolUsuario: number = 0;
  emailUsuario = '';

  constructor(private router: Router, private authService: AuthService) {}

  ngOnInit() {
    const usuario = this.authService.getUserPayload();
    this.rolUsuario = Number(usuario?.id_rol) || 0;
    this.emailUsuario = typeof usuario?.email === 'string' ? usuario.email : '';
  }

  get nombreRol(): string {
    switch (this.rolUsuario) {
      case 1:
        return 'Master';
      case 2:
        return 'Técnico';
      case 3:
        return 'Ventas / Atención al cliente';
      default:
        return '';
    }
  }

  logout() {
    // Limpia TODO primero
    localStorage.clear();
    sessionStorage.clear();

    // Delay mínimo para que Angular procese
    setTimeout(() => {
      this.router.navigateByUrl('/login', { replaceUrl: true });
    }, 100);
  }
}
