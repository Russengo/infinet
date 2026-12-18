import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AtencionService } from '../../services/atencion';
import { Cliente } from '../../models/cliente';
import { OrdenTrabajo } from '../../models/orden-trabajo';
import { Tecnico } from '../../models/tecnico';
import { ChangeDetectorRef } from '@angular/core';
import { PaginacionComponent } from '../paginacion.component';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-atencion-cliente',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginacionComponent],
  templateUrl: './atencion.html',
  styleUrls: ['./atencion.css'],
})
export class AtencionClienteComponent implements OnInit {
  clientes: Cliente[] = [];
  clientesFiltrados: Cliente[] = [];
  tecnicos: Tecnico[] = [];
  misOrdenes: OrdenTrabajo[] = [];
  readonly elementosPorPagina = 20;
  paginaMisOrdenes = 1;
  paginaClientesFiltrados = 1;
  paginaMaterialesDetalle = 1;
  busquedaOrdenes = '';
  filtroTipoOrdenes = '';
  filtroEstadoOrdenes = '';

  nuevoCliente: Cliente = this.getNewClienteModel();
  nuevaOrden: OrdenTrabajo = this.getNewOrdenModel();
  clienteBusqueda = '';
  mostrarResultadosClientes = false;
  readonly fechaMinima = this.getFechaHoy();

  mostrarFormularioCliente: boolean = false;
  mostrarFormularioOrden: boolean = false;
  mostrarModalAsignacion: boolean = false;
  mostrarModalDetalles: boolean = false;
  errorMessage: string | null = null;
  mensajeErrorAsignacion: string | null = null;
  mensaje: string = '';
  ordenParaAsignar: OrdenTrabajo | null = null;
  ordenEnDetalle: OrdenTrabajo | null = null;
  idTecnicoAAsignar: number | null = null;
  cargandoTecnicos = false;
  asignandoTecnico = false;
  puedeGestionarVisitas = false;
  editandoFechaVisita = false;
  guardandoFechaVisita = false;
  fechaVisitaEdicion = '';
  errorFechaVisita = '';
  mensajeFechaVisita = '';

  readonly MAX_ORDENES_PENDIENTES = 10;

  get estadoOrdenEnDetalle(): string {
    const estado = (this.ordenEnDetalle?.estado ?? '').trim().toLowerCase().replace(/\s+/g, '_');
    return estado === 'completada' ? 'finalizada' : estado;
  }

  get ordenActivaEnDetalle(): boolean {
    return ['pendiente', 'asignada', 'en_proceso'].includes(this.estadoOrdenEnDetalle);
  }

  // ID del usuario logueado
  private readonly idUsuarioLogueado = 10;

  constructor(
    private atencionService: AtencionService,
    private cdr: ChangeDetectorRef,
    private authService: AuthService
  ) {}

  ngOnInit(): void {
    this.puedeGestionarVisitas = [1, 3].includes(this.authService.getRolUsuario() ?? 0);
    this.cargarDatosIniciales();
  }

  private getNewClienteModel(): Cliente {
    return {
      id_cliente: 0,
      nombre: '',
      apellido: '',
      provincia: '',
      localidad: '',
      direccion: '',
    } as Cliente;
  }

  private getNewOrdenModel(): OrdenTrabajo {
    return {
      id_orden: 0,
      id_cliente: 0,
      id_usuario_atencion: this.idUsuarioLogueado,
      id_tecnico_asignado: null,
      tipo: 'instalacion',
      descripcion: '',
      direccion_trabajo: '',
      estado: 'pendiente',
      fecha_creacion: new Date(),
      fecha_asignacion: null,
    } as OrdenTrabajo;
  }

  private getFechaHoy(): string {
    const hoy = new Date();
    const año = hoy.getFullYear();
    const mes = String(hoy.getMonth() + 1).padStart(2, '0');
    const dia = String(hoy.getDate()).padStart(2, '0');
    return `${año}-${mes}-${dia}`;
  }

  private normalizarTexto(texto: string): string {
    return texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  private normalizarEstadoOrden(estado: string): string {
    const normalizado = estado.trim().toLowerCase().replace(/\s+/g, '_');
    return normalizado === 'completada' ? 'finalizada' : normalizado;
  }

  get ordenesFiltradas(): OrdenTrabajo[] {
    const busqueda = this.normalizarTexto(this.busquedaOrdenes.trim());
    const tipoFiltro = this.filtroTipoOrdenes.toLowerCase();
    const estadoFiltro = this.normalizarEstadoOrden(this.filtroEstadoOrdenes);

    return this.misOrdenes.filter((orden) => {
      const nombreCliente = this.normalizarTexto(
        `${orden.cliente_nombre || orden.cliente?.nombre || ''} ${
          orden.cliente_apellido || orden.cliente?.apellido || ''
        }`
      );
      const coincideCliente = !busqueda || nombreCliente.includes(busqueda);
      const coincideTipo = !tipoFiltro || orden.tipo.toLowerCase() === tipoFiltro;
      const coincideEstado =
        !estadoFiltro || this.normalizarEstadoOrden(orden.estado) === estadoFiltro;
      return coincideCliente && coincideTipo && coincideEstado;
    });
  }

  get misOrdenesPagina(): OrdenTrabajo[] {
    const inicio = (this.paginaMisOrdenes - 1) * this.elementosPorPagina;
    return this.ordenesFiltradas.slice(inicio, inicio + this.elementosPorPagina);
  }

  get clientesFiltradosPagina(): Cliente[] {
    const inicio = (this.paginaClientesFiltrados - 1) * this.elementosPorPagina;
    return this.clientesFiltrados.slice(inicio, inicio + this.elementosPorPagina);
  }

  get materialesDetallePagina(): NonNullable<OrdenTrabajo['materiales_usados']> {
    const materiales = this.ordenEnDetalle?.materiales_usados || [];
    const inicio = (this.paginaMaterialesDetalle - 1) * this.elementosPorPagina;
    return materiales.slice(inicio, inicio + this.elementosPorPagina);
  }

  private ajustarPaginaOrdenes(): void {
    const ultimaPagina = Math.max(
      1,
      Math.ceil(this.ordenesFiltradas.length / this.elementosPorPagina)
    );
    this.paginaMisOrdenes = Math.min(this.paginaMisOrdenes, ultimaPagina);
  }

  cambiarFiltrosOrdenes(): void {
    this.paginaMisOrdenes = 1;
  }

  filtrarClientes(consulta: string): void {
    this.paginaClientesFiltrados = 1;
    const busqueda = this.normalizarTexto(consulta.trim());
    this.nuevaOrden.id_cliente = 0;
    this.nuevaOrden.direccion_trabajo = '';
    this.clientesFiltrados = this.clientes.filter((cliente) => {
      const nombre = this.normalizarTexto(cliente.nombre);
      const apellido = this.normalizarTexto(cliente.apellido);
      return nombre.includes(busqueda) || apellido.includes(busqueda);
    });
    this.mostrarResultadosClientes = true;
  }

  onClienteSeleccionado(cliente: Cliente): void {
    this.nuevaOrden.id_cliente = cliente.id_cliente;
    this.nuevaOrden.direccion_trabajo = cliente.direccion;
    this.clienteBusqueda = `${cliente.nombre} ${cliente.apellido}`;
    this.clientesFiltrados = [cliente];
    this.paginaClientesFiltrados = 1;
    this.mostrarResultadosClientes = false;
  }

  cargarDatosIniciales(): void {
    this.errorMessage = null;

    // Cargar Clientes
    this.atencionService.getClientes().subscribe({
      next: (data) => {
        this.clientes = data.sort((a, b) => Number(b.id_cliente) - Number(a.id_cliente));
        this.clientesFiltrados = this.clientes;
      },
      error: (err) => (this.errorMessage = 'Error cargando clientes.'),
    });

    // Cargar Técnicos (para asignación)
    this.atencionService.getTecnicosDisponibles().subscribe({
      next: (data) => (this.tecnicos = data as Tecnico[]),
      error: (err) => (this.errorMessage = 'Error cargando técnicos disponibles.'),
    });

    // Cargar TODAS las órdenes y filtrar por usuario logueado
    this.atencionService.getTodasLasOrdenes().subscribe({
      next: (data) => {
        const ordenes = data.sort((a, b) => Number(b.id_orden) - Number(a.id_orden));
        console.log('✅ Todas las órdenes recibidas:', ordenes);
        console.log('🔐 ID usuario logueado:', this.idUsuarioLogueado);

        this.misOrdenes = ordenes;
        this.ajustarPaginaOrdenes();

        console.log('📌 Órdenes filtradas para mostrar:', this.misOrdenes);
      },
      error: (err) => (this.errorMessage = 'Error cargando órdenes.'),
    });
  }

  guardarCliente(): void {
    this.errorMessage = null;
    if (!this.nuevoCliente.nombre || !this.nuevoCliente.direccion) {
      this.errorMessage = 'Faltan campos obligatorios del cliente.';
      return;
    }

    this.atencionService.createCliente(this.nuevoCliente).subscribe({
      next: (res: any) => {
        const clienteCreado = res.cliente;
        this.mensaje = `Cliente registrado con éxito.`;
        setTimeout(() => (this.mensaje = ''), 8000);
        this.clientes = [...this.clientes, clienteCreado].sort(
          (a, b) => Number(b.id_cliente) - Number(a.id_cliente)
        );
        this.mostrarFormularioCliente = false;
        this.nuevoCliente = this.getNewClienteModel();
      },
      error: (err) => {
        this.errorMessage =
          'Error al registrar cliente: ' + (err.error?.error || 'Fallo de conexión.');
      },
    });
  }

  abrirFormularioOrden(): void {
    if (this.clientes.length === 0) {
      this.errorMessage = 'Debe haber clientes registrados para crear una orden.';
      return;
    }
    this.nuevaOrden = this.getNewOrdenModel();
    this.clienteBusqueda = '';
    this.clientesFiltrados = this.clientes;
    this.mostrarResultadosClientes = false;
    this.mostrarFormularioOrden = true;
  }

  esOrdenAsignable(orden: OrdenTrabajo): boolean {
    return orden.estado === 'pendiente' && !orden.id_tecnico_asignado;
  }

  abrirModalAsignacion(orden: OrdenTrabajo): void {
    if (!this.esOrdenAsignable(orden)) return;

    this.ordenParaAsignar = orden;
    this.idTecnicoAAsignar = null;
    this.mensajeErrorAsignacion = null;
    this.mostrarModalAsignacion = true;
    this.cargandoTecnicos = true;

    this.atencionService.getTecnicosDisponibles().subscribe({
      next: (tecnicos) => {
        this.tecnicos = tecnicos;
        this.cargandoTecnicos = false;
      },
      error: (err) => {
        console.error('Error cargando técnicos disponibles:', err);
        this.mensajeErrorAsignacion = 'No se pudieron cargar los técnicos disponibles.';
        this.cargandoTecnicos = false;
      },
    });
  }

  cerrarModalAsignacion(): void {
    this.mostrarModalAsignacion = false;
    this.ordenParaAsignar = null;
    this.idTecnicoAAsignar = null;
    this.mensajeErrorAsignacion = null;
  }

  asignarTecnico(): void {
    if (!this.ordenParaAsignar || !this.idTecnicoAAsignar) {
      this.mensajeErrorAsignacion = 'Selecciona un técnico para continuar.';
      return;
    }

    this.asignandoTecnico = true;
    this.mensajeErrorAsignacion = null;
    this.atencionService
      .asignarTecnicoOrden(this.ordenParaAsignar.id_orden, this.idTecnicoAAsignar)
      .subscribe({
        next: ({ orden }) => {
          this.misOrdenes = this.misOrdenes
            .map((actual) => (actual.id_orden === orden.id_orden ? orden : actual))
            .sort((a, b) => Number(b.id_orden) - Number(a.id_orden));
          this.ajustarPaginaOrdenes();
          this.mensaje = `Técnico ${orden.tecnico_nombre || ''} asignado a la orden #${orden.id_orden}.`;
          this.cerrarModalAsignacion();
          this.asignandoTecnico = false;

          this.atencionService.getTecnicosDisponibles().subscribe({
            next: (tecnicos) => (this.tecnicos = tecnicos),
            error: (err) => console.error('Error actualizando carga de técnicos:', err),
          });
        },
        error: (err) => {
          this.mensajeErrorAsignacion =
            err.error?.error || 'No se pudo asignar el técnico a la orden.';
          this.asignandoTecnico = false;
        },
      });
  }

  verDetalles(orden: OrdenTrabajo): void {
    this.ordenEnDetalle = orden;
    this.paginaMaterialesDetalle = 1;
    this.fechaVisitaEdicion = this.fechaParaInput(orden.fecha_asignacion);
    this.editandoFechaVisita = false;
    this.errorFechaVisita = '';
    this.mensajeFechaVisita = '';
    this.mostrarModalDetalles = true;
  }

  cerrarModalDetalles(): void {
    if (this.guardandoFechaVisita) return;
    this.mostrarModalDetalles = false;
    this.ordenEnDetalle = null;
    this.paginaMaterialesDetalle = 1;
    this.editandoFechaVisita = false;
    this.errorFechaVisita = '';
    this.mensajeFechaVisita = '';
  }

  private fechaParaInput(fecha: Date | string | null | undefined): string {
    if (!fecha) return '';
    const valor = String(fecha);
    if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor;
    const fechaParseada = new Date(valor);
    if (Number.isNaN(fechaParseada.getTime())) return '';
    const año = fechaParseada.getFullYear();
    const mes = String(fechaParseada.getMonth() + 1).padStart(2, '0');
    const dia = String(fechaParseada.getDate()).padStart(2, '0');
    return `${año}-${mes}-${dia}`;
  }

  abrirEdicionFechaVisita(): void {
    if (!this.ordenEnDetalle || !this.ordenActivaEnDetalle || !this.puedeGestionarVisitas) {
      return;
    }
    this.fechaVisitaEdicion = this.fechaParaInput(this.ordenEnDetalle.fecha_asignacion);
    this.errorFechaVisita = '';
    this.mensajeFechaVisita = '';
    this.editandoFechaVisita = true;
  }

  cancelarEdicionFechaVisita(): void {
    if (this.guardandoFechaVisita) return;
    this.editandoFechaVisita = false;
    this.errorFechaVisita = '';
    this.fechaVisitaEdicion = this.fechaParaInput(this.ordenEnDetalle?.fecha_asignacion);
  }

  guardarFechaVisita(): void {
    if (!this.ordenEnDetalle || !this.fechaVisitaEdicion) {
      this.errorFechaVisita = 'Selecciona una fecha para la visita.';
      return;
    }

    this.guardandoFechaVisita = true;
    this.errorFechaVisita = '';
    this.mensajeFechaVisita = '';
    this.atencionService
      .actualizarFechaVisita(this.ordenEnDetalle.id_orden, this.fechaVisitaEdicion)
      .subscribe({
        next: ({ orden }) => {
          const ordenActualizada = {
            ...this.ordenEnDetalle!,
            fecha_asignacion: orden.fecha_asignacion,
          };
          this.ordenEnDetalle = ordenActualizada;
          this.misOrdenes = this.misOrdenes.map((actual) =>
            actual.id_orden === ordenActualizada.id_orden ? ordenActualizada : actual
          );
          this.fechaVisitaEdicion = this.fechaParaInput(orden.fecha_asignacion);
          this.editandoFechaVisita = false;
          this.guardandoFechaVisita = false;
          this.mensajeFechaVisita = 'Fecha de visita actualizada.';
        },
        error: (err) => {
          this.guardandoFechaVisita = false;
          this.errorFechaVisita =
            err.error?.error || 'No se pudo actualizar la fecha de visita.';
        },
      });
  }

  asignarDesdeDetalles(): void {
    if (!this.ordenEnDetalle) return;
    const orden = this.ordenEnDetalle;
    this.cerrarModalDetalles();
    this.abrirModalAsignacion(orden);
  }

  nombreTecnico(orden: OrdenTrabajo): string {
    if (orden.tecnico) {
      return `${orden.tecnico.nombre} ${orden.tecnico.apellido}`;
    }
    return orden.tecnico_nombre || 'Sin asignar';
  }

  notasVisitaSinRespuesta(orden: OrdenTrabajo): string[] {
    return (orden.solucion_reclamo || '')
      .split(/\r?\n/)
      .filter((nota) => nota.includes('Visita sin respuesta'));
  }

  tieneVisitaSinRespuesta(orden: OrdenTrabajo): boolean {
    return this.notasVisitaSinRespuesta(orden).length > 0;
  }

  mostrarIndicadorVisitaSinRespuesta(orden: OrdenTrabajo): boolean {
    const estado = (orden.estado || '').trim().toLowerCase().replace(/\s+/g, '_');
    return (
      !['finalizada', 'completada', 'cancelada'].includes(estado) &&
      this.tieneVisitaSinRespuesta(orden)
    );
  }

  guardarOrden(): void {
    this.errorMessage = null;

    // Validaciones de datos obligatorios
    if (!this.nuevaOrden.id_cliente || !this.nuevaOrden.descripcion) {
      this.errorMessage = 'Debe seleccionar un cliente y describir la orden.';
      return;
    }

    if (
      this.nuevaOrden.fecha_asignacion &&
      String(this.nuevaOrden.fecha_asignacion).slice(0, 10) < this.fechaMinima
    ) {
      this.errorMessage = 'La Fecha de Visita no puede ser anterior a hoy.';
      return;
    }

    // Validación de carga máxima del técnico (solo si se asigna)
    if (this.nuevaOrden.id_tecnico_asignado) {
      const tecnico = this.tecnicos.find(
        (t) => t.id_usuario === this.nuevaOrden.id_tecnico_asignado
      );
      if (tecnico && (tecnico.ordenes_pendientes ?? 0) >= this.MAX_ORDENES_PENDIENTES) {
        this.errorMessage = 'Este técnico ya tiene la carga máxima permitida.';
        return;
      }
      this.nuevaOrden.estado = 'asignada';
    } else {
      this.nuevaOrden.estado = 'pendiente';
    }

    // Si pasó todas las validaciones, enviamos la orden al backend
    this.atencionService.createOrden(this.nuevaOrden).subscribe({
      next: (res: any) => {
        const ordenCreada = res.orden;

        // Asignación visual extra de nombres
        if (ordenCreada.id_tecnico_asignado) {
          const tecnico = this.tecnicos.find(
            (t) => t.id_usuario === ordenCreada.id_tecnico_asignado
          );
          ordenCreada.tecnico_nombre = tecnico ? `${tecnico.nombre} ${tecnico.apellido}` : 'N/A';
        } else {
          ordenCreada.tecnico_nombre = 'N/A';
        }

        const cliente = this.clientes.find((c) => c.id_cliente === ordenCreada.id_cliente);
        ordenCreada.cliente_nombre = cliente
          ? `${cliente.nombre} ${cliente.apellido}`
          : 'Cliente desconocido';

        this.mensaje = `Orden creada y ${ordenCreada.estado}.`;
        setTimeout(() => (this.mensaje = ''), 8000);

        this.misOrdenes = [...this.misOrdenes, ordenCreada].sort(
          (a, b) => Number(b.id_orden) - Number(a.id_orden)
        );
        this.paginaMisOrdenes = 1;
        this.ajustarPaginaOrdenes();
        this.cdr.detectChanges();
        this.mostrarFormularioOrden = false;

        if (ordenCreada.id_tecnico_asignado) {
          this.atencionService
            .getTecnicosDisponibles()
            .subscribe((data) => (this.tecnicos = data as Tecnico[]));
        }
      },
      error: (err) => {
        this.errorMessage =
          'Error al crear la orden: ' + (err.error?.error || 'Fallo de conexión.');
      },
    });
  }
  // Función de utilidad para mostrar la carga en la interfaz
  getCargaTecnico(tecnico: Tecnico): string {
    const carga = (tecnico as any).ordenes_pendientes || 0;
    return `Carga: ${carga}/${this.MAX_ORDENES_PENDIENTES}`;
  }

}
