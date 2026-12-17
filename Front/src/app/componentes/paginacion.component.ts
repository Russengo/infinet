import { CommonModule } from '@angular/common';
import {
  Component,
  EventEmitter,
  Input,
  Output,
} from '@angular/core';

@Component({
  selector: 'app-paginacion',
  standalone: true,
  imports: [CommonModule],
  template: `
    <nav *ngIf="totalPaginas > 1" aria-label="Paginación" class="mt-3">
      <ul class="pagination justify-content-center flex-wrap mb-0">
        <li class="page-item" [class.disabled]="paginaVisible === 1">
          <button
            type="button"
            class="page-link"
            [disabled]="paginaVisible === 1"
            (click)="cambiarPagina(paginaVisible - 1)"
          >
            Anterior
          </button>
        </li>
        <li
          *ngFor="let numero of numerosPagina"
          class="page-item"
          [class.active]="paginaVisible === numero"
        >
          <button type="button" class="page-link" (click)="cambiarPagina(numero)">
            {{ numero }}
          </button>
        </li>
        <li class="page-item" [class.disabled]="paginaVisible === totalPaginas">
          <button
            type="button"
            class="page-link"
            [disabled]="paginaVisible === totalPaginas"
            (click)="cambiarPagina(paginaVisible + 1)"
          >
            Siguiente
          </button>
        </li>
      </ul>
    </nav>
  `,
})
export class PaginacionComponent {
  @Input() totalItems = 0;
  @Input() pagina = 1;
  @Input() elementosPorPagina = 20;
  @Output() paginaChange = new EventEmitter<number>();

  get totalPaginas(): number {
    return Math.ceil(this.totalItems / this.elementosPorPagina);
  }

  get numerosPagina(): number[] {
    return Array.from({ length: this.totalPaginas }, (_, indice) => indice + 1);
  }

  get paginaVisible(): number {
    return Math.max(1, Math.min(this.pagina, this.totalPaginas || 1));
  }

  cambiarPagina(pagina: number): void {
    if (pagina >= 1 && pagina <= this.totalPaginas && pagina !== this.paginaVisible) {
      this.paginaChange.emit(pagina);
    }
  }
}
