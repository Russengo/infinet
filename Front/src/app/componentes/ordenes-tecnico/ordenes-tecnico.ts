import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AtencionService } from '../../services/atencion';
import { OrdenTrabajo } from '../../models/orden-trabajo';
import { AuthService } from '../../services/auth.service';
import { PaginacionComponent } from '../paginacion.component';

// 1. IMPORTAMOS EL SERVICIO DE INVENTARIO
import { InventarioService } from '../../services/inventario.service';

type MaterialUsado = { id_producto: number; cantidad_usada: number; nombre: string };

@Component({
  selector: 'app-ordenes-tecnico',
  templateUrl: './ordenes-tecnico.html',
  styleUrls: ['./ordenes-tecnico.css'],
  standalone: true,
  imports: [CommonModule, FormsModule, PaginacionComponent],
})
export class OrdenesTecnicoComponent implements OnInit {
  readonly elementosPorPagina = 20;
  paginaActual = 1;
  ordenes: OrdenTrabajo[] = [];
  errorMessage: string = '';
  isLoading: boolean = true;
  esMaster = false;

  mostrarModal: boolean = false;
  modoEdicionFinalizada: boolean = false;
  ordenSeleccionada: OrdenTrabajo | null = null;
  solucion_reclamo: string = '';
  mensaje: string = '';
  mostrarModalCancelacion = false;
  ordenParaCancelar: OrdenTrabajo | null = null;
  motivoCancelacion = '';
  mostrarModalSinRespuesta = false;
  ordenSinRespuesta: OrdenTrabajo | null = null;
  comentarioSinRespuesta = '';
  errorSinRespuesta = '';
  registrandoSinRespuesta = false;

  // --- VARIABLES NUEVAS PARA INSUMOS ---
  listaInventario: any[] = []; // Para llenar el <select>
  materialesUsados: MaterialUsado[] = [];
  private materialesUsadosOriginales: MaterialUsado[] = [];

  // Variables temporales para los inputs del formulario
  idProductoSeleccionado: number | null = null;
  cantidadInput: number = 1;
  paginaMateriales = 1;

  get ordenesPagina(): OrdenTrabajo[] {
    const inicio = (this.paginaActual - 1) * this.elementosPorPagina;
    return this.ordenes.slice(inicio, inicio + this.elementosPorPagina);
  }

  get materialesUsadosPagina(): MaterialUsado[] {
    const inicio = (this.paginaMateriales - 1) * this.elementosPorPagina;
    return this.materialesUsados.slice(inicio, inicio + this.elementosPorPagina);
  }

  get productosCamionetaDisponibles(): any[] {
    return this.listaInventario.filter((producto) => Number(producto.cantidad) > 0);
  }

  private ajustarPaginaMateriales(): void {
    const ultimaPagina = Math.max(
      1,
      Math.ceil(this.materialesUsados.length / this.elementosPorPagina)
    );
    this.paginaMateriales = Math.min(this.paginaMateriales, ultimaPagina);
  }

  private ajustarPagina(totalItems: number): void {
    const ultimaPagina = Math.max(1, Math.ceil(totalItems / this.elementosPorPagina));
    this.paginaActual = Math.min(this.paginaActual, ultimaPagina);
  }

  constructor(
    private atencionService: AtencionService,
    private authService: AuthService,
    private inventarioService: InventarioService
  ) {}

  ngOnInit(): void {
    this.esMaster = this.authService.getRolUsuario() === 1;
    this.cargarOrdenes();
    this.cargarInventario(); // Cargamos el stock al inicial
  }

  cargarOrdenes(): void {
    this.isLoading = true;
    this.errorMessage = '';

    this.atencionService.getOrdenesAsignadasATecnico().subscribe({
      next: (data) => {
        this.ordenes = data.sort((a, b) => Number(b.id_orden) - Number(a.id_orden));
        this.ajustarPagina(this.ordenes.length);
        this.isLoading = false;
      },
      error: (err) => {
        this.ordenes = [];
        this.ajustarPagina(0);
        this.errorMessage = 'No se pudieron cargar las órdenes. Intente de nuevo.';
        this.isLoading = false;
        console.error(err);
      },
    });
  }

  // Carga la lista de productos para el desplegable ---
  cargarInventario() {
    this.inventarioService.getMiStockCamioneta().subscribe({
      next: (data) => {
        this.listaInventario = data.sort(
          (a, b) => Number(b.id_producto) - Number(a.id_producto)
        );
      },
      error: (err) => {
        this.mensaje = err.error?.error || 'No se pudo cargar el stock de la camioneta.';
        setTimeout(() => (this.mensaje = ''), 8000);
        console.error('Error cargando stock de la camioneta:', err);
      },
    });
  }

  // Agregar material al carrito local -----
  agregarMaterial() {
    if (
      !this.idProductoSeleccionado ||
      !Number.isInteger(this.cantidadInput) ||
      this.cantidadInput <= 0
    ) {
      return;
    }

    const idProducto = Number(this.idProductoSeleccionado);
    const producto = this.listaInventario.find((p) => Number(p.id_producto) === idProducto);

    if (producto) {
      const cantidadOriginal = this.materialesUsadosOriginales
        .filter((material) => material.id_producto === idProducto)
        .reduce((total, material) => total + material.cantidad_usada, 0);
      const cantidadNueva = this.materialesUsados
        .filter((material) => material.id_producto === idProducto)
        .reduce((total, material) => total + material.cantidad_usada, 0);
      const stockAdicionalRequerido = Math.max(
        0,
        cantidadNueva + this.cantidadInput - cantidadOriginal
      );
      if (stockAdicionalRequerido > Number(producto.cantidad)) {
        this.mensaje = `Stock insuficiente en la camioneta. Disponible: ${producto.cantidad}.`;
        return;
      }

      this.materialesUsados.push({
        id_producto: idProducto,
        nombre: producto.nombre,
        cantidad_usada: this.cantidadInput,
      });
      this.mensaje = '';
      this.paginaMateriales = Math.ceil(
        this.materialesUsados.length / this.elementosPorPagina
      );

      // Reseteamos los inputs para agregar otro
      this.idProductoSeleccionado = null;
      this.cantidadInput = 1;
    }
  }

  // --- NUEVO: Eliminar del carrito local ---
  eliminarMaterial(index: number) {
    const indiceReal = (this.paginaMateriales - 1) * this.elementosPorPagina + index;
    this.materialesUsados.splice(indiceReal, 1);
    this.ajustarPaginaMateriales();
  }

  cambiarEstado(idOrden: number, nuevoEstado: string, observaciones?: string): void {
    const datos: { estado: string; solucion_reclamo?: string } = { estado: nuevoEstado };
    if (nuevoEstado === 'cancelada') {
      datos.solucion_reclamo = observaciones?.trim() || '';
    }

    this.atencionService.actualizarEstadoOrden(idOrden, datos).subscribe({
      next: () => {
        this.mensaje = `Estado de la orden #${idOrden} actualizado a ${this.obtenerNombreEstado(
          nuevoEstado
        )}.`;
        setTimeout(() => (this.mensaje = ''), 8000);
        if (nuevoEstado === 'cancelada') this.cerrarModalCancelacion();
        this.cargarOrdenes();
      },
      error: (err) => {
        this.mensaje = `Error al cambiar el estado: ${err.error?.error || 'Fallo de conexión'}`;
        setTimeout(() => (this.mensaje = ''), 8000);
        console.error(err);
      },
    });
  }

  abrirModalCancelacion(orden: OrdenTrabajo): void {
    this.ordenParaCancelar = orden;
    this.motivoCancelacion = '';
    this.mostrarModalCancelacion = true;
  }

  cerrarModalCancelacion(): void {
    this.mostrarModalCancelacion = false;
    this.ordenParaCancelar = null;
    this.motivoCancelacion = '';
  }

  confirmarCancelacion(): void {
    if (!this.ordenParaCancelar) return;
    this.cambiarEstado(
      this.ordenParaCancelar.id_orden,
      'cancelada',
      this.motivoCancelacion
    );
  }

  abrirModalSinRespuesta(orden: OrdenTrabajo): void {
    this.ordenSinRespuesta = orden;
    this.comentarioSinRespuesta = '';
    this.errorSinRespuesta = '';
    this.mostrarModalSinRespuesta = true;
  }

  cerrarModalSinRespuesta(): void {
    if (this.registrandoSinRespuesta) return;
    this.mostrarModalSinRespuesta = false;
    this.ordenSinRespuesta = null;
    this.comentarioSinRespuesta = '';
    this.errorSinRespuesta = '';
  }

  confirmarSinRespuesta(): void {
    if (!this.ordenSinRespuesta || this.registrandoSinRespuesta) return;

    this.registrandoSinRespuesta = true;
    this.errorSinRespuesta = '';
    this.atencionService
      .registrarVisitaSinRespuesta(
        this.ordenSinRespuesta.id_orden,
        this.comentarioSinRespuesta.trim()
      )
      .subscribe({
        next: () => {
          const idOrden = this.ordenSinRespuesta!.id_orden;
          this.registrandoSinRespuesta = false;
          this.cerrarModalSinRespuesta();
          this.mensaje = `Visita sin respuesta registrada para la orden #${idOrden}.`;
          setTimeout(() => (this.mensaje = ''), 8000);
          this.cargarOrdenes();
        },
        error: (err) => {
          this.registrandoSinRespuesta = false;
          this.errorSinRespuesta =
            err.error?.error || 'No se pudo registrar la visita sin respuesta.';
        },
      });
  }

  abrirModalFinalizar(orden: OrdenTrabajo): void {
    this.modoEdicionFinalizada = false;
    this.ordenSeleccionada = orden;
    this.solucion_reclamo = '';
    this.materialesUsados = []; // Limpiamos campo buff al inciar
    this.materialesUsadosOriginales = [];
    this.paginaMateriales = 1;
    this.idProductoSeleccionado = null;
    this.cantidadInput = 1;
    this.mostrarModal = true;
  }

  abrirModalEditar(orden: OrdenTrabajo): void {
    this.modoEdicionFinalizada = true;
    this.ordenSeleccionada = orden;
    this.solucion_reclamo = orden.solucion_reclamo || '';
    this.materialesUsados = (orden.materiales_usados || []).map((material) => ({
      id_producto: Number(material.id_producto),
      nombre: material.nombre_producto || `Producto ${material.id_producto}`,
      cantidad_usada: Number(material.cantidad_usada),
    }));
    this.materialesUsadosOriginales = this.materialesUsados.map((material) => ({ ...material }));
    this.paginaMateriales = 1;
    this.idProductoSeleccionado = null;
    this.cantidadInput = 1;
    this.mostrarModal = true;
  }

  cerrarModal(): void {
    this.mostrarModal = false;
    this.modoEdicionFinalizada = false;
    this.ordenSeleccionada = null;
    this.solucion_reclamo = '';
    this.materialesUsados = []; // <--- Limpiamos el campo al cerrar
    this.materialesUsadosOriginales = [];
    this.paginaMateriales = 1;
    this.idProductoSeleccionado = null;
    this.cantidadInput = 1;
  }

  confirmarFinalizar(): void {
    if (!this.ordenSeleccionada || this.solucion_reclamo.trim().length < 5) {
      this.mensaje = 'Debe proporcionar una solución (mínimo 5 caracteres).';
      setTimeout(() => (this.mensaje = ''), 8000);
      return;
    }

    // --- ACTUALIZADO: Enviamos también los materiales ---
    const payload = {
      estado: 'completada',
      solucion_reclamo: this.solucion_reclamo,
      materiales: this.materialesUsados,
    };

    if (this.modoEdicionFinalizada) {
      this.atencionService
        .editarOrdenFinalizada(this.ordenSeleccionada.id_orden, {
          solucion_reclamo: this.solucion_reclamo,
          materiales: this.materialesUsados.map(({ id_producto, cantidad_usada }) => ({
            id_producto,
            cantidad_usada,
          })),
        })
        .subscribe({
          next: () => {
            this.mensaje = `Orden #${this.ordenSeleccionada!.id_orden} actualizada correctamente.`;
            setTimeout(() => (this.mensaje = ''), 8000);
            this.cerrarModal();
            this.cargarOrdenes();
            this.cargarInventario();
          },
          error: (err) => {
            this.mensaje = `Error al editar la orden: ${
              err.error?.error || 'Fallo de conexión'
            }`;
            setTimeout(() => (this.mensaje = ''), 8000);
            console.error(err);
          },
        });
      return;
    }

    this.atencionService.actualizarEstadoOrden(this.ordenSeleccionada.id_orden, payload).subscribe({
      next: () => {
        this.mensaje = `Orden #${this.ordenSeleccionada!.id_orden} completada exitosamente.`;
        setTimeout(() => (this.mensaje = ''), 8000);
        this.cerrarModal();
        this.cargarOrdenes();
        this.cargarInventario(); // Se actualiza el stock
      },
      error: (err) => {
        this.mensaje = `Error al completar la orden: ${err.error.error || 'Fallo de conexión'}`;
        setTimeout(() => (this.mensaje = ''), 8000);
        console.error(err);
      },
    });
  }

  obtenerNombreEstado(estado: string): string {
    switch (estado) {
      case 'asignada':
        return 'Asignada';
      case 'en_proceso':
        return 'En Proceso';
      case 'completada':
      case 'finalizada':
        return 'Finalizada';
      case 'cancelada':
        return 'Cancelada';
      default:
        return 'Pendiente';
    }
  }
}
