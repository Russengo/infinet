import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { AuthService } from '../../services/auth.service';
import { MetricasService } from '../../services/metricas';
import { AtencionService } from '../../services/atencion';
import { InventarioService } from '../../services/inventario.service';
import { PaginacionComponent } from '../paginacion.component';

type MaterialEdicion = {
  id_producto: number;
  cantidad_usada: number;
  nombre: string;
};

type ItemCargaCamioneta = {
  id_producto: number;
  cantidad: number;
  nombre: string;
  unidad_medida: string;
};

type TarjetaTipo =
  | 'clientes'
  | 'usuarios'
  | 'stock'
  | 'ordenesTotales'
  | 'ordenesTecnico'
  | 'reclamosTecnico'
  | 'reclamosAtencion'
  | 'solicitudesPendientes'
  | 'ordenesTecnicoPendientes'
  | 'ordenesTecnicoCanceladas'
  | 'solicitudesAsignadas';

@Component({
  selector: 'app-metricas',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginacionComponent],
  templateUrl: './metricas.html',
  styleUrls: ['./metricas.css'],
})
export class MetricasComponent implements OnInit {
  rolUsuario: number = 0;
  tarjetaSeleccionada: TarjetaTipo | null = null;

  totalUsuarios: number = 0;
  totalClientes: number = 0;
  ordenesAbiertas: number = 0;
  reclamosAbiertos: number = 0;
  stockBajo: number = 0;
  ordenesAbiertasMaster: number = 0;
  ordenesPendientesTecnico: number = 0;
  ordenesPendientesAtencion: number = 0;
  instalacionesPendientes: number = 0;
  reclamosPendientesTecnico: number = 0;
  totalOrdenesSistema: number = 0;
  totalOrdenes: number = 0;

  filtroTipo: string = '';
  filtroEstado: string = '';
  filtroCliente: string = '';
  readonly ordenesPorPagina = 20;
  paginaActual = 1;
  readonly elementosPorPaginaDetalle = 20;
  paginaDetalleActual = 1;

  detalleOrdenesOriginal: any[] = [];
  detalleOrdenesFiltrado: any[] = [];
  detalleOrdenesTotales: any[] = [];
  detalleClientes: any[] = [];
  detalleUsuarios: any[] = [];
  detalleStock: any[] = [];
  detalleOrdenesTecnico: any[] = [];
  detalleReclamosTecnico: any[] = [];
  detalleReclamosAtencion: any[] = [];
  detalleSolicitudesPendientes: any[] = [];
  detalleSolicitudesAsignadas: any[] = [];
  detalleOrdenesTecnicoPendientes: any[] = [];
  ordenesPorEstadoTecnico: any[] = [];

  mensajeError: string = '';
  mensajeExito: string = '';
  estadoDetalleTecnico = 'finalizada';
  stockCamioneta: any[] = [];
  productosDeposito: any[] = [];
  productosParaCargar: ItemCargaCamioneta[] = [];
  mostrarModalCargaCamioneta = false;
  productoParaCargar: number | null = null;
  cantidadParaCargar = 1;
  mensajeErrorCamioneta = '';
  cargandoStockCamioneta = false;
  cargandoProductosDeposito = false;
  cargandoCamioneta = false;
  mostrarModalDevolverCamioneta = false;
  productoParaDevolver: any = null;
  cantidadDevolverCamioneta = 1;
  devolviendoCamioneta = false;
  mensajeErrorDevolucion = '';
  ordenEditando: any = null;
  modoCierreOrden = false;
  mostrarModalEdicion = false;
  observacionesEdicion = '';
  materialesEdicion: MaterialEdicion[] = [];
  materialesEdicionOriginales: MaterialEdicion[] = [];
  paginaMaterialesEdicion = 1;
  inventarioEdicion: any[] = [];
  idProductoEdicion: number | null = null;
  cantidadEdicion = 1;
  mensajeErrorEdicion = '';

  constructor(
    private router: Router,
    private authService: AuthService,
    private metricasService: MetricasService,
    private atencionService: AtencionService,
    private inventarioService: InventarioService
  ) {}

  ngOnInit(): void {
    this.rolUsuario = this.authService.getRolUsuario() ?? 0;

    if (this.rolUsuario === 1) {
      this.cargarMaster();
    } else if (this.rolUsuario === 2) {
      this.cargarTecnico();
    } else if (this.rolUsuario === 3) {
      this.cargarAtencion();
    }
  }

  mostrarDetalle(tipo: TarjetaTipo) {
    this.tarjetaSeleccionada = this.tarjetaSeleccionada === tipo ? null : tipo;
    this.paginaDetalleActual = 1;
  }

  paginaDetalle<T>(elementos: T[]): T[] {
    const inicio = (this.paginaDetalleActual - 1) * this.elementosPorPaginaDetalle;
    return elementos.slice(inicio, inicio + this.elementosPorPaginaDetalle);
  }

  private ajustarPaginaDetalle(totalItems: number): void {
    const ultimaPagina = Math.max(1, Math.ceil(totalItems / this.elementosPorPaginaDetalle));
    this.paginaDetalleActual = Math.min(this.paginaDetalleActual, ultimaPagina);
  }

  private ordenarPorIdDesc<T extends Record<string, any>>(elementos: T[], campo: string): T[] {
    return [...elementos].sort((a, b) => Number(b[campo]) - Number(a[campo]));
  }

  get materialesEdicionPagina(): MaterialEdicion[] {
    const inicio = (this.paginaMaterialesEdicion - 1) * this.elementosPorPaginaDetalle;
    return this.materialesEdicion.slice(inicio, inicio + this.elementosPorPaginaDetalle);
  }

  get productosCamionetaEdicion(): any[] {
    return this.inventarioEdicion.filter((producto) => Number(producto.cantidad) > 0);
  }

  get productosDepositoDisponibles(): any[] {
    return this.productosDeposito.filter(
      (producto) => this.stockDepositoDisponible(producto) > 0
    );
  }

  stockDepositoDisponible(producto: any): number {
    const reservado = this.productosParaCargar
      .filter((item) => item.id_producto === Number(producto.id_producto))
      .reduce((total, item) => total + item.cantidad, 0);
    return Math.max(0, Number(producto.stock_actual) - reservado);
  }

  get cargaCamionetaValida(): boolean {
    const producto = this.productosDeposito.find(
      (item) => Number(item.id_producto) === Number(this.productoParaCargar)
    );
    return Boolean(
      producto &&
        Number.isInteger(Number(this.cantidadParaCargar)) &&
        Number(this.cantidadParaCargar) > 0 &&
        Number(this.cantidadParaCargar) <= this.stockDepositoDisponible(producto)
    );
  }

  get devolucionCamionetaValida(): boolean {
    const disponible = Number(this.productoParaDevolver?.cantidad);
    const cantidad = Number(this.cantidadDevolverCamioneta);
    return Number.isInteger(cantidad) && cantidad > 0 && cantidad <= disponible;
  }
  cargarMaster() {
    this.metricasService.getMasterMetricas().subscribe({
      next: (data) => {
        this.totalClientes = data.totalClientes;
        this.totalUsuarios = data.totalUsuarios;
        this.reclamosAbiertos = data.reclamosAbiertos;
        this.stockBajo = data.stockBajo;
        this.ordenesAbiertasMaster = data.instalacionesPendientes;
      },
      error: () => (this.mensajeError = 'No se pudieron cargar las métricas del administrador.'),
    });
    this.metricasService.getOrdenesTotales().subscribe({
      next: (lista) => {
        this.totalOrdenesSistema = lista.length;
      },
      error: () => {
        this.totalOrdenesSistema = 0;
      },
    });
  }

  cargarTecnico() {
    this.cargarStockCamioneta();
    this.metricasService.getTecnicoMetricas().subscribe({
      next: (data) => {
        this.ordenesPorEstadoTecnico = data.ordenesPorEstado;
        this.reclamosAbiertos = data.reclamosPendientes;
        this.ordenesPendientesTecnico = data.instalacionesPendientes;
      },
      error: () => (this.mensajeError = 'No se pudieron cargar las métricas del técnico.'),
    });
  }

  cargarStockCamioneta(): void {
    this.cargandoStockCamioneta = true;
    this.inventarioService.getMiStockCamioneta().subscribe({
      next: (productos) => {
        this.stockCamioneta = this.ordenarPorIdDesc(productos, 'id_producto');
        this.cargandoStockCamioneta = false;
        this.mensajeErrorCamioneta = '';
      },
      error: (err) => {
        this.cargandoStockCamioneta = false;
        this.mensajeErrorCamioneta =
          err.error?.error || 'No se pudo cargar el stock de la camioneta.';
      },
    });
  }

  abrirModalCargaCamioneta(): void {
    this.productosParaCargar = [];
    this.productoParaCargar = null;
    this.cantidadParaCargar = 1;
    this.mensajeErrorCamioneta = '';
    this.mostrarModalCargaCamioneta = true;
    this.cargarProductosDeposito();
  }

  cerrarModalCargaCamioneta(): void {
    this.mostrarModalCargaCamioneta = false;
    this.productosParaCargar = [];
    this.productoParaCargar = null;
    this.cantidadParaCargar = 1;
    this.mensajeErrorCamioneta = '';
  }

  agregarProductoCargaCamioneta(): void {
    if (!this.cargaCamionetaValida) {
      this.mensajeErrorCamioneta =
        'Selecciona un producto y una cantidad válida dentro del stock disponible.';
      return;
    }

    const idProducto = Number(this.productoParaCargar);
    const producto = this.productosDeposito.find(
      (item) => Number(item.id_producto) === idProducto
    );
    if (!producto) {
      this.mensajeErrorCamioneta = 'El producto seleccionado ya no está disponible en el depósito.';
      return;
    }

    this.productosParaCargar.push({
      id_producto: idProducto,
      cantidad: Number(this.cantidadParaCargar),
      nombre: producto.nombre,
      unidad_medida: producto.unidad_medida,
    });
    this.productoParaCargar = null;
    this.cantidadParaCargar = 1;
    this.mensajeErrorCamioneta = '';
  }

  quitarProductoCargaCamioneta(indice: number): void {
    this.productosParaCargar.splice(indice, 1);
    this.mensajeErrorCamioneta = '';
  }

  private cargarProductosDeposito(): void {
    this.cargandoProductosDeposito = true;
    this.inventarioService.getProductos().subscribe({
      next: (productos) => {
        this.productosDeposito = this.ordenarPorIdDesc(productos, 'id_producto');
        this.cargandoProductosDeposito = false;
      },
      error: (err) => {
        this.cargandoProductosDeposito = false;
        this.mensajeErrorCamioneta =
          err.error?.error || 'No se pudo cargar el inventario del depósito central.';
      },
    });
  }

  confirmarCargaCamioneta(): void {
    if (this.productosParaCargar.length === 0) {
      this.mensajeErrorCamioneta = 'Agrega al menos un producto antes de confirmar la carga.';
      return;
    }

    this.cargandoCamioneta = true;
    this.mensajeErrorCamioneta = '';
    this.inventarioService
      .cargarCamioneta({
        items: this.productosParaCargar.map(({ id_producto, cantidad }) => ({
          id_producto,
          cantidad,
        })),
      })
      .subscribe({
        next: () => {
          this.cargandoCamioneta = false;
          this.mensajeExito = 'Stock transferido a la camioneta correctamente.';
          setTimeout(() => (this.mensajeExito = ''), 8000);
          this.cerrarModalCargaCamioneta();
          this.cargarStockCamioneta();
          this.cargarProductosDeposito();
        },
        error: (err) => {
          this.cargandoCamioneta = false;
          this.mensajeErrorCamioneta =
            err.error?.error || 'No se pudo transferir el stock a la camioneta.';
          this.cargarProductosDeposito();
        },
      });
  }

  abrirModalDevolverCamioneta(producto: any): void {
    this.productoParaDevolver = producto;
    this.cantidadDevolverCamioneta = 1;
    this.mensajeErrorDevolucion = '';
    this.mostrarModalDevolverCamioneta = true;
  }

  cerrarModalDevolverCamioneta(): void {
    this.mostrarModalDevolverCamioneta = false;
    this.productoParaDevolver = null;
    this.cantidadDevolverCamioneta = 1;
    this.mensajeErrorDevolucion = '';
  }

  confirmarDevolucionCamioneta(): void {
    if (!this.productoParaDevolver || !this.devolucionCamionetaValida) {
      this.mensajeErrorDevolucion =
        'Ingresa una cantidad positiva que no supere el stock de la camioneta.';
      return;
    }

    this.devolviendoCamioneta = true;
    this.mensajeErrorDevolucion = '';
    this.inventarioService
      .devolverDeposito({
        id_producto: Number(this.productoParaDevolver.id_producto),
        cantidad: Number(this.cantidadDevolverCamioneta),
      })
      .subscribe({
        next: () => {
          this.devolviendoCamioneta = false;
          this.cerrarModalDevolverCamioneta();
          this.mensajeExito = 'Stock devuelto al depósito central correctamente.';
          setTimeout(() => (this.mensajeExito = ''), 8000);
          this.cargarStockCamioneta();
          this.cargarProductosDeposito();
        },
        error: (err) => {
          this.devolviendoCamioneta = false;
          this.mensajeErrorDevolucion =
            err.error?.error || 'No se pudo devolver el stock al depósito central.';
        },
      });
  }

  cargarAtencion() {
    this.metricasService.getAtencionMetricas().subscribe({
      next: (data) => {
        this.totalClientes = data.totalClientes;
        this.reclamosAbiertos = data.reclamosAbiertos;
        this.ordenesPendientesAtencion = data.nuevasSolicitudes;
      },
      error: () => (this.mensajeError = 'No se pudieron cargar las métricas de atención.'),
    });
  }

  logout() {
    this.authService.logout();
    this.router.navigate(['/login']);
  }

  verClientes() {
    this.metricasService.getClientesDetalle().subscribe({
      next: (d) => {
        this.detalleClientes = this.ordenarPorIdDesc(d, 'id_cliente');
        this.ajustarPaginaDetalle(this.detalleClientes.length);
        this.mensajeError = '';
      },
      error: () => (this.mensajeError = 'No se pudo cargar el detalle de clientes.'),
    });
  }

  verUsuarios() {
    this.metricasService.getUsuariosDetalle().subscribe({
      next: (d) => {
        this.detalleUsuarios = this.ordenarPorIdDesc(d, 'id_usuario');
        this.ajustarPaginaDetalle(this.detalleUsuarios.length);
        this.mensajeError = '';
      },
      error: () => (this.mensajeError = 'No se pudo cargar el detalle de usuarios.'),
    });
  }

  verStockBajo() {
    this.metricasService.getStockBajoDetalle().subscribe({
      next: (d) => {
        this.detalleStock = this.ordenarPorIdDesc(d, 'id_producto');
        this.ajustarPaginaDetalle(this.detalleStock.length);
        this.mensajeError = '';
      },
      error: () => (this.mensajeError = 'No se pudo cargar el detalle de stock bajo.'),
    });
  }

  // TÉCNICO
  verOrdenesTecnico() {
    this.estadoDetalleTecnico = 'finalizada';
    this.metricasService.getOrdenesTecnicoDetalle().subscribe({
      next: (data) => {
        this.detalleOrdenesTecnico = this.ordenarPorIdDesc(data, 'id_orden').filter(
          (o: any) => o.estado === 'finalizada' || o.estado === 'completada'
        );
        this.ajustarPaginaDetalle(this.detalleOrdenesTecnico.length);
        this.mensajeError = '';
      },
      error: () => {
        this.mensajeError = 'No se pudo cargar las órdenes del técnico.';
      },
    });
  }

  abrirModalEdicionFinalizada(orden: any): void {
    this.modoCierreOrden = false;
    this.ordenEditando = orden;
    this.observacionesEdicion = orden.solucion_reclamo || '';
    this.materialesEdicion = (orden.materiales_usados || []).map((material: any) => ({
      id_producto: Number(material.id_producto),
      cantidad_usada: Number(material.cantidad_usada),
      nombre: material.nombre_producto || `Producto ${material.id_producto}`,
    }));
    this.materialesEdicionOriginales = this.materialesEdicion.map((material) => ({ ...material }));
    this.mensajeErrorEdicion = '';
    this.inventarioEdicion = [];
    this.paginaMaterialesEdicion = 1;
    this.idProductoEdicion = null;
    this.cantidadEdicion = 1;
    this.mostrarModalEdicion = true;
    this.inventarioService.getMiStockCamioneta().subscribe({
      next: (productos) => (this.inventarioEdicion = productos),
      error: () => {
        this.mensajeErrorEdicion = 'No se pudo cargar el stock de la camioneta para editar materiales.';
      },
    });
  }

  abrirModalCompletarOrden(orden: any): void {
    this.modoCierreOrden = true;
    this.ordenEditando = orden;
    this.observacionesEdicion = '';
    this.materialesEdicion = [];
    this.materialesEdicionOriginales = [];
    this.mensajeErrorEdicion = '';
    this.inventarioEdicion = [];
    this.paginaMaterialesEdicion = 1;
    this.idProductoEdicion = null;
    this.cantidadEdicion = 1;
    this.mostrarModalEdicion = true;
    this.inventarioService.getMiStockCamioneta().subscribe({
      next: (productos) => (this.inventarioEdicion = productos),
      error: () => {
        this.mensajeErrorEdicion = 'No se pudo cargar el stock de la camioneta para completar la orden.';
      },
    });
  }

  iniciarOrdenTecnico(orden: any): void {
    if (orden.estado !== 'asignada') return;
    this.atencionService
      .actualizarEstadoOrden(orden.id_orden, { estado: 'en_proceso' })
      .subscribe({
        next: () => {
          this.mensajeExito = `La orden #${orden.id_orden} se inició correctamente.`;
          setTimeout(() => (this.mensajeExito = ''), 8000);
          this.recargarDetalleOrdenesTecnico();
          this.cargarTecnico();
        },
        error: (err) => {
          this.mensajeError = err.error?.error || 'No se pudo iniciar la orden.';
        },
      });
  }

  agregarMaterialEdicion(): void {
    if (
      !this.idProductoEdicion ||
      !Number.isInteger(this.cantidadEdicion) ||
      this.cantidadEdicion <= 0
    ) {
      return;
    }

    const idProducto = Number(this.idProductoEdicion);
    const producto = this.inventarioEdicion.find(
      (item) => Number(item.id_producto) === idProducto
    );
    if (!producto) return;

    const cantidadOriginal = this.materialesEdicionOriginales
      .filter((material) => material.id_producto === idProducto)
      .reduce((total, material) => total + material.cantidad_usada, 0);
    const cantidadNueva = this.materialesEdicion
      .filter((material) => material.id_producto === idProducto)
      .reduce((total, material) => total + material.cantidad_usada, 0);
    const stockAdicionalRequerido = Math.max(
      0,
      cantidadNueva + this.cantidadEdicion - cantidadOriginal
    );
    if (stockAdicionalRequerido > Number(producto.cantidad)) {
      this.mensajeErrorEdicion = `Stock insuficiente en la camioneta. Disponible: ${producto.cantidad}.`;
      return;
    }

    this.mensajeErrorEdicion = '';
    this.materialesEdicion.push({
      id_producto: idProducto,
      cantidad_usada: this.cantidadEdicion,
      nombre: producto.nombre,
    });
    this.paginaMaterialesEdicion = Math.ceil(
      this.materialesEdicion.length / this.elementosPorPaginaDetalle
    );
    this.idProductoEdicion = null;
    this.cantidadEdicion = 1;
  }

  eliminarMaterialEdicion(indice: number): void {
    const indiceReal =
      (this.paginaMaterialesEdicion - 1) * this.elementosPorPaginaDetalle + indice;
    this.materialesEdicion.splice(indiceReal, 1);
    const ultimaPagina = Math.max(
      1,
      Math.ceil(this.materialesEdicion.length / this.elementosPorPaginaDetalle)
    );
    this.paginaMaterialesEdicion = Math.min(this.paginaMaterialesEdicion, ultimaPagina);
  }

  cerrarModalEdicion(): void {
    this.mostrarModalEdicion = false;
    this.modoCierreOrden = false;
    this.ordenEditando = null;
    this.materialesEdicion = [];
    this.materialesEdicionOriginales = [];
    this.paginaMaterialesEdicion = 1;
    this.observacionesEdicion = '';
    this.idProductoEdicion = null;
    this.cantidadEdicion = 1;
    this.mensajeErrorEdicion = '';
  }

  guardarOrdenTecnico(): void {
    if (!this.ordenEditando) return;
    if (this.observacionesEdicion.trim().length < 5) {
      this.mensajeErrorEdicion = 'Las observaciones deben tener al menos 5 caracteres.';
      return;
    }

    this.mensajeErrorEdicion = '';
    const materiales = this.materialesEdicion.map(({ id_producto, cantidad_usada }) => ({
      id_producto,
      cantidad_usada,
    }));
    const solicitud = this.modoCierreOrden
      ? this.atencionService.actualizarEstadoOrden(this.ordenEditando.id_orden, {
          estado: 'completada',
          solucion_reclamo: this.observacionesEdicion.trim(),
          materiales,
        })
      : this.atencionService.editarOrdenFinalizada(this.ordenEditando.id_orden, {
          solucion_reclamo: this.observacionesEdicion.trim(),
          materiales,
        });
    const estabaCompletando = this.modoCierreOrden;
    solicitud.subscribe({
      next: () => {
        this.cerrarModalEdicion();
        this.mensajeExito = estabaCompletando
          ? 'La orden se completó correctamente.'
          : 'La orden finalizada se actualizó correctamente.';
        setTimeout(() => (this.mensajeExito = ''), 8000);
        this.recargarDetalleOrdenesTecnico();
        this.cargarTecnico();
      },
      error: (err) => {
        this.mensajeErrorEdicion =
          err.error?.error ||
          (estabaCompletando
            ? 'No se pudo completar la orden.'
            : 'No se pudo actualizar la orden finalizada.');
      },
    });
  }

  private recargarDetalleOrdenesTecnico(): void {
    this.metricasService.getOrdenesTecnicoDetalle().subscribe({
      next: (data) => {
        const ordenes = this.ordenarPorIdDesc(data, 'id_orden');
        this.detalleOrdenesTecnico =
          this.estadoDetalleTecnico === 'finalizada'
            ? ordenes.filter((o: any) => o.estado === 'finalizada' || o.estado === 'completada')
            : ordenes.filter((o: any) => o.estado === this.estadoDetalleTecnico);
        this.ajustarPaginaDetalle(this.detalleOrdenesTecnico.length);
        this.mensajeError = '';
      },
      error: () => (this.mensajeError = 'No se pudieron actualizar las órdenes del técnico.'),
    });
  }

  verReclamosTecnico() {
    this.metricasService.getReclamosTecnicoDetalle().subscribe({
      next: (d) => {
        this.detalleReclamosTecnico = this.ordenarPorIdDesc(d, 'id_orden');
        this.ajustarPaginaDetalle(this.detalleReclamosTecnico.length);
        this.mensajeError = '';
      },
      error: () => (this.mensajeError = 'No se pudo cargar los reclamos del técnico.'),
    });
  }

  // ATENCIÓN
  verReclamosAtencion() {
    this.metricasService.getReclamosAtencionDetalle().subscribe({
      next: (d) => {
        this.detalleReclamosAtencion = this.ordenarPorIdDesc(d, 'id_orden');
        this.ajustarPaginaDetalle(this.detalleReclamosAtencion.length);
        this.mensajeError = '';
      },
      error: () => (this.mensajeError = 'No se pudo cargar los reclamos abiertos.'),
    });
  }

  verSolicitudesPendientes() {
    this.metricasService.getSolicitudesPendientesDetalle().subscribe({
      next: (d) => {
        this.detalleSolicitudesPendientes = this.ordenarPorIdDesc(d, 'id_orden');
        this.ajustarPaginaDetalle(this.detalleSolicitudesPendientes.length);
        this.mensajeError = '';
      },
      error: () => (this.mensajeError = 'No se pudo cargar las solicitudes pendientes.'),
    });
  }

  verSolicitudesAsignadas() {
    this.metricasService.getSolicitudesAsignadasDetalle().subscribe({
      next: (d) => {
        this.detalleSolicitudesAsignadas = this.ordenarPorIdDesc(d, 'id_orden');
        this.ajustarPaginaDetalle(this.detalleSolicitudesAsignadas.length);
        this.mensajeError = '';
      },
      error: () => (this.mensajeError = 'No se pudo cargar las solicitudes asignadas.'),
    });
  }

  verOrdenesTecnicoPendientes() {
    this.tarjetaSeleccionada = 'ordenesTecnicoPendientes';
    this.metricasService.getOrdenesTecnicoDetalle().subscribe({
      next: (data) => {
        this.detalleOrdenesTecnicoPendientes = this.ordenarPorIdDesc(data, 'id_orden').filter(
          (o: any) => o.estado === 'pendiente' && o.tipo === 'instalacion'
        );
        this.ajustarPaginaDetalle(this.detalleOrdenesTecnicoPendientes.length);
        this.mensajeError = '';
      },
      error: () => {
        this.mensajeError = 'No se pudo cargar las órdenes pendientes del técnico.';
      },
    });
  }

  verOrdenesTecnicoFinalizadas() {
    this.estadoDetalleTecnico = 'finalizada';
    this.metricasService.getOrdenesTecnicoDetalle().subscribe({
      next: (data) => {
        this.detalleOrdenesTecnico = this.ordenarPorIdDesc(data, 'id_orden').filter(
          (o: any) => o.estado === 'finalizada' || o.estado === 'completada'
        );
        this.ajustarPaginaDetalle(this.detalleOrdenesTecnico.length);
        this.mensajeError = '';
      },
      error: () => (this.mensajeError = 'No se pudo cargar las órdenes finalizadas del técnico.'),
    });
  }

  verOrdenesTecnicoEnProceso() {
    this.estadoDetalleTecnico = 'en_proceso';
    this.metricasService.getOrdenesTecnicoDetalle().subscribe({
      next: (data) => {
        this.detalleOrdenesTecnico = this.ordenarPorIdDesc(data, 'id_orden').filter((o: any) => o.estado === 'en_proceso');
        this.ajustarPaginaDetalle(this.detalleOrdenesTecnico.length);
        this.mensajeError = '';
      },
      error: () => (this.mensajeError = 'No se pudo cargar las órdenes en proceso del técnico.'),
    });
  }

  verOrdenesTecnicoAsignadas() {
    this.estadoDetalleTecnico = 'asignada';
    this.metricasService.getOrdenesTecnicoDetalle().subscribe({
      next: (data) => {
        this.detalleOrdenesTecnico = this.ordenarPorIdDesc(data, 'id_orden').filter((o: any) => o.estado === 'asignada');
        this.ajustarPaginaDetalle(this.detalleOrdenesTecnico.length);
        this.mensajeError = '';
      },
      error: () => (this.mensajeError = 'No se pudo cargar las órdenes asignadas del técnico.'),
    });
  }

  verOrdenesTecnicoCanceladas() {
    this.estadoDetalleTecnico = 'cancelada';
    this.metricasService.getOrdenesTecnicoDetalle().subscribe({
      next: (data) => {
        this.detalleOrdenesTecnico = this.ordenarPorIdDesc(data, 'id_orden').filter((o: any) => o.estado === 'cancelada');
        this.ajustarPaginaDetalle(this.detalleOrdenesTecnico.length);
        this.mensajeError = '';
      },
      error: () => (this.mensajeError = 'No se pudo cargar las órdenes canceladas del técnico.'),
    });
  }

  verOrdenesTotales() {
    this.filtroTipo = '';
    this.filtroEstado = '';
    this.filtroCliente = '';
    this.paginaActual = 1;

    this.metricasService.getOrdenesTotales().subscribe({
      next: (data) => {
        this.detalleOrdenesOriginal = this.ordenarPorIdDesc(data, 'id_orden');
        this.totalOrdenesSistema = data.length;
        this.aplicarFiltros();
        this.mensajeError = '';
      },
      error: () => {
        this.mensajeError = 'No se pudieron cargar todas las órdenes del sistema.';
      },
    });
  }

  aplicarFiltros() {
    this.paginaActual = 1;
    const estadoFiltro = this.normalizarEstado(this.filtroEstado);
    const busquedaCliente = this.normalizarTexto(this.filtroCliente);

    this.detalleOrdenesFiltrado = this.detalleOrdenesOriginal.filter((o) => {
      const coincideTipo = this.filtroTipo === '' || o.tipo === this.filtroTipo;
      const estadoOrden = this.normalizarEstado(o.estado);
      const coincideEstado =
        !estadoFiltro ||
        estadoOrden === estadoFiltro ||
        (estadoFiltro === 'finalizada' && estadoOrden === 'completada');
      const nombreCliente = this.normalizarTexto(
        `${o.cliente?.nombre ?? ''} ${o.cliente?.apellido ?? ''}`
      );
      const coincideCliente = !busquedaCliente || nombreCliente.includes(busquedaCliente);

      return coincideTipo && coincideEstado && coincideCliente;
    });
  }

  get totalPaginas(): number {
    return Math.ceil(this.detalleOrdenesFiltrado.length / this.ordenesPorPagina);
  }

  get ordenesPagina(): any[] {
    const inicio = (this.paginaActual - 1) * this.ordenesPorPagina;
    return this.detalleOrdenesFiltrado.slice(inicio, inicio + this.ordenesPorPagina);
  }

  get numerosPagina(): number[] {
    return Array.from({ length: this.totalPaginas }, (_, indice) => indice + 1);
  }

  cambiarPagina(pagina: number): void {
    if (pagina >= 1 && pagina <= this.totalPaginas) {
      this.paginaActual = pagina;
    }
  }

  obtenerNombreRol(idRol: number | string): string {
    switch (Number(idRol)) {
      case 1:
        return 'Master';
      case 2:
        return 'Técnico';
      case 3:
        return 'Atención al cliente';
      default:
        return 'Rol desconocido';
    }
  }

  obtenerNombreEstado(estado: string): string {
    switch (this.normalizarEstado(estado)) {
      case 'finalizada':
      case 'completada':
        return 'Finalizada';
      case 'cancelada':
        return 'Cancelada';
      case 'asignada':
        return 'Asignada';
      case 'en_proceso':
        return 'En proceso';
      case 'pendiente':
        return 'Pendiente';
      default:
        return estado;
    }
  }

  obtenerClaseEstado(estado: string): string {
    switch (this.normalizarEstado(estado)) {
      case 'finalizada':
      case 'completada':
        return 'bg-success';
      case 'cancelada':
        return 'bg-danger';
      case 'asignada':
        return 'bg-info text-dark';
      case 'en_proceso':
        return 'bg-warning text-dark';
      case 'pendiente':
      default:
        return 'bg-secondary';
    }
  }

  private normalizarEstado(estado: string | null | undefined): string {
    const normalizado = (estado ?? '').trim().toLowerCase().replace(/\s+/g, '_');
    return normalizado === 'enproceso' ? 'en_proceso' : normalizado;
  }

  private normalizarTexto(texto: string): string {
    return texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }
}
