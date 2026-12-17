import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { ClientesService } from '../../services/clientes';
import { FormsModule } from '@angular/forms';
import { PaginacionComponent } from '../paginacion.component';

@Component({
  selector: 'app-clientes-lista',
  templateUrl: './clientes.html',
  standalone: true,
  imports: [FormsModule, CommonModule, PaginacionComponent],
})
export class Clientes implements OnInit {
  readonly elementosPorPagina = 20;
  paginaActual = 1;
  clientes: any[] = [];
  termino = '';
  mensaje = '';
  editando: number | null = null; // ID del cliente que se está editando
  clienteEdit: any = {}; // Datos editables

  constructor(private clientesService: ClientesService) {}

  ngOnInit() {
    this.obtenerTodos();
  }

  get clientesPagina(): any[] {
    const inicio = (this.paginaActual - 1) * this.elementosPorPagina;
    return this.clientes.slice(inicio, inicio + this.elementosPorPagina);
  }

  private ajustarPagina(totalItems: number): void {
    const ultimaPagina = Math.max(1, Math.ceil(totalItems / this.elementosPorPagina));
    this.paginaActual = Math.min(this.paginaActual, ultimaPagina);
  }

  obtenerTodos() {
    this.clientesService.getClientes().subscribe(
      (data) => {
        this.clientes = data.sort((a, b) => Number(b.id_cliente) - Number(a.id_cliente));
        this.ajustarPagina(this.clientes.length);
        if (!data.length) {
          this.mensaje = 'No hay clientes para mostrar.';
        } else {
          // No limpiar mensaje aquí para que no desaparezca rápido,
          // o si quieres limpiar, hazlo despues del timeout
          // this.mensaje = '';
        }
        this.cancelarEdicion();

        // Opcional: Limpiar mensaje después de 8 segundos si es informativo
        if (this.mensaje) {
          setTimeout(() => (this.mensaje = ''), 8000);
        }
      },
      (_) => {
        this.clientes = [];
        this.ajustarPagina(0);
        this.mensaje = 'No se pudieron cargar los clientes.';
        setTimeout(() => (this.mensaje = ''), 8000);
      }
    );
  }

  buscar() {
    this.paginaActual = 1;
    if (this.termino.trim() === '') {
      this.obtenerTodos();
      return;
    }
    this.clientesService.buscarClientes(this.termino.trim()).subscribe((data) => {
      this.clientes = data.sort((a, b) => Number(b.id_cliente) - Number(a.id_cliente));
      this.ajustarPagina(this.clientes.length);
      if (data.length === 0) this.mensaje = 'No se encontraron clientes con ese dato.';
      else this.mensaje = '';
      this.cancelarEdicion();
    });
  }

  eliminar(id: number) {
    if (confirm('¿Seguro que deseas eliminar el cliente?')) {
      this.clientesService.deleteCliente(id).subscribe(
        () => {
          this.obtenerTodos(); // Recarga la lista después de eliminar
          this.mensaje = 'Cliente eliminado correctamente.';
          setTimeout(() => (this.mensaje = ''), 8000);
        },
        (err) => {
          this.mensaje = 'Error al eliminar cliente.';
          setTimeout(() => (this.mensaje = ''), 8000);
        }
      );
    }
  }

  editar(cliente: any) {
    this.editando = cliente.id_cliente;
    // Clona los datos para edición local
    this.clienteEdit = { ...cliente };
  }

  guardar() {
    this.clientesService.updateCliente(this.editando!, this.clienteEdit).subscribe(
      () => {
        this.obtenerTodos();
        this.mensaje = 'Cliente actualizado correctamente.';
        setTimeout(() => (this.mensaje = ''), 8000);
      },
      (err) => {
        this.mensaje = 'Error al actualizar cliente.';
        setTimeout(() => (this.mensaje = ''), 8000);
      }
    );
  }

  cancelarEdicion() {
    this.editando = null;
    this.clienteEdit = {};
  }
}
