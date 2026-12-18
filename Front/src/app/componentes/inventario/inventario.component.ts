import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { InventarioService } from '../../services/inventario.service';
import { PaginacionComponent } from '../paginacion.component';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-inventario',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginacionComponent],
  templateUrl: './inventario.component.html',
  styleUrls: ['./inventario.component.css'],
})
export class InventarioComponent implements OnInit {
  readonly elementosPorPagina = 20;
  paginaProductos = 1;
  paginaAlertas = 1;
  paginaStockTecnicos = 1;
  listaProductos: any[] = [];
  alertas: any[] = [];
  stockTecnicos: any[] = [];
  cargando: boolean = false;
  cargandoStockTecnicos = false;
  esMaster = false;
  errorStockTecnicos = '';
  mostrarModalStockCamioneta = false;
  tecnicoSeleccionado: any = null;

  mostrarAlertas: boolean = false;

  // Lógica del modal
  mostrarModal: boolean = false;
  mensaje: string = '';
  errorGuardar = '';
  guardando = false;
  mostrarModalAgregarStock = false;
  productoParaAgregarStock: any = null;
  cantidadStockIngresado = 0;
  agregandoStock = false;
  errorAgregarStock = '';

  productoActual: any = {
    id_producto: null,
    nombre: '',
    descripcion: '',
    stock_actual: 0,
    stock_minimo: 0,
    unidad_medida: 'Unidades',
  };

  constructor(
    private inventarioService: InventarioService,
    private authService: AuthService
  ) {}

  get productosPagina(): any[] {
    const inicio = (this.paginaProductos - 1) * this.elementosPorPagina;
    return this.listaProductos.slice(inicio, inicio + this.elementosPorPagina);
  }

  get alertasPagina(): any[] {
    const inicio = (this.paginaAlertas - 1) * this.elementosPorPagina;
    return this.alertas.slice(inicio, inicio + this.elementosPorPagina);
  }

  get stockTecnicosPagina(): any[] {
    const inicio = (this.paginaStockTecnicos - 1) * this.elementosPorPagina;
    return this.stockTecnicos.slice(inicio, inicio + this.elementosPorPagina);
  }

  get cantidadStockIngresadoValida(): boolean {
    const cantidad = Number(this.cantidadStockIngresado);
    return Number.isInteger(cantidad) && cantidad > 0;
  }

  private ajustarPagina(totalItems: number, paginaActual: number): number {
    const ultimaPagina = Math.max(1, Math.ceil(totalItems / this.elementosPorPagina));
    return Math.min(paginaActual, ultimaPagina);
  }

  ngOnInit(): void {
    this.esMaster = this.authService.getRolUsuario() === 1;
    this.cargarInventario();
    this.cargarAlertas();
    if (this.esMaster) this.cargarStockTecnicos();
  }

  cargarStockTecnicos(): void {
    this.cargandoStockTecnicos = true;
    this.errorStockTecnicos = '';
    this.inventarioService.getStockTecnicos().subscribe({
      next: (data) => {
        this.stockTecnicos = data.sort(
          (a, b) => Number(b.id_tecnico) - Number(a.id_tecnico)
        );
        this.paginaStockTecnicos = this.ajustarPagina(
          this.stockTecnicos.length,
          this.paginaStockTecnicos
        );
        this.cargandoStockTecnicos = false;
      },
      error: (err) => {
        this.cargandoStockTecnicos = false;
        this.errorStockTecnicos =
          err.error?.error || 'No se pudo cargar el stock de las camionetas.';
      },
    });
  }

  cargarInventario() {
    this.cargando = true;
    this.inventarioService.getProductos().subscribe(
      (data: any) => {
        this.listaProductos = data.sort(
          (a: any, b: any) => Number(b.id_producto) - Number(a.id_producto)
        );
        this.paginaProductos = this.ajustarPagina(
          this.listaProductos.length,
          this.paginaProductos
        );
        this.cargando = false;
      },
      (error) => {
        console.error(error);
        this.cargando = false;
      }
    );
  }

  cargarAlertas() {
    this.inventarioService.getAlertasStock().subscribe(
      (data: any) => {
        console.log('ALERTAS DESDE API:', data);

        this.alertas = data.sort(
          (a: any, b: any) => Number(b.id_alerta) - Number(a.id_alerta)
        );
        this.paginaAlertas = this.ajustarPagina(this.alertas.length, this.paginaAlertas);
        if (this.alertas.length === 0) {
          this.mostrarAlertas = false;
        }
      },
      (error) => console.error(error)
    );
  }
  resolverAlerta(id_alerta: number) {
    this.inventarioService.resolverAlerta(id_alerta).subscribe(() => {
      this.cargarAlertas();
    });
  }

  nuevoProducto() {
    this.productoActual = {
      id_producto: null,
      nombre: '',
      descripcion: '',
      stock_actual: 0,
      stock_minimo: 0,
      unidad_medida: 'Unidades',
    };
    this.errorGuardar = '';
    this.mostrarModal = true;
  }

  editarProducto(item: any) {
    this.productoActual = { ...item };
    this.errorGuardar = '';
    this.mostrarModal = true;
  }

  abrirModalAgregarStock(producto: any): void {
    this.productoParaAgregarStock = producto;
    this.cantidadStockIngresado = 0;
    this.errorAgregarStock = '';
    this.mostrarModalAgregarStock = true;
  }

  cerrarModalAgregarStock(): void {
    this.mostrarModalAgregarStock = false;
    this.productoParaAgregarStock = null;
    this.cantidadStockIngresado = 0;
    this.errorAgregarStock = '';
  }

  confirmarAgregarStock(): void {
    if (!this.productoParaAgregarStock || !this.cantidadStockIngresadoValida) {
      this.errorAgregarStock = 'Ingresa una cantidad entera mayor a cero.';
      return;
    }

    this.agregandoStock = true;
    this.errorAgregarStock = '';
    this.inventarioService
      .agregarStock(
        Number(this.productoParaAgregarStock.id_producto),
        Number(this.cantidadStockIngresado)
      )
      .subscribe({
        next: () => {
          this.agregandoStock = false;
          this.cerrarModalAgregarStock();
          this.cargarInventario();
          this.cargarAlertas();
          this.mensaje = 'Stock ingresado correctamente.';
          setTimeout(() => (this.mensaje = ''), 5000);
        },
        error: (err) => {
          this.agregandoStock = false;
          this.errorAgregarStock =
            err.error?.error || 'No se pudo agregar el stock al producto.';
        },
      });
  }

  verStockCamioneta(tecnico: any): void {
    this.tecnicoSeleccionado = tecnico;
    this.mostrarModalStockCamioneta = true;
  }

  cerrarModalStockCamioneta(): void {
    this.mostrarModalStockCamioneta = false;
    this.tecnicoSeleccionado = null;
  }

  cerrarModal() {
    if (this.guardando) return;
    this.mostrarModal = false;
    this.errorGuardar = '';
  }

  guardar() {
    this.errorGuardar = '';
    const stockActual = Number(this.productoActual.stock_actual);
    const stockMinimo = Number(this.productoActual.stock_minimo);
    if (
      !this.productoActual.nombre?.trim() ||
      this.productoActual.stock_actual === '' ||
      this.productoActual.stock_actual === null ||
      this.productoActual.stock_actual === undefined ||
      !Number.isInteger(stockActual) ||
      stockActual < 0 ||
      this.productoActual.stock_minimo === '' ||
      this.productoActual.stock_minimo === null ||
      this.productoActual.stock_minimo === undefined ||
      !Number.isInteger(stockMinimo) ||
      stockMinimo < 0 ||
      !this.productoActual.unidad_medida
    ) {
      this.errorGuardar =
        'Completa el nombre y la unidad, e ingresa valores enteros no negativos para el stock.';
      return;
    }

    const payload = {
      nombre: this.productoActual.nombre.trim(),
      descripcion: this.productoActual.descripcion || '',
      stock_actual: stockActual,
      stock_minimo: stockMinimo,
      unidad_medida: this.productoActual.unidad_medida,
    };

    this.guardando = true;
    if (this.productoActual.id_producto) {
      this.inventarioService
        .actualizarProducto(Number(this.productoActual.id_producto), payload)
        .subscribe({
          next: () => {
            this.guardando = false;
            this.cerrarModal();
            this.cargarInventario();
            this.cargarAlertas();
            this.mensaje = 'Actualizado exitosamente.';
            setTimeout(() => (this.mensaje = ''), 5000);
          },
          error: (err) => {
            this.guardando = false;
            this.errorGuardar =
              err.error?.error || 'No se pudo actualizar el material.';
          },
        });
    } else {
      this.inventarioService.crearProducto(payload).subscribe({
        next: () => {
          this.guardando = false;
          this.cerrarModal();
          this.cargarInventario();
          this.cargarAlertas();
          this.mensaje = 'Creado exitosamente.';
          setTimeout(() => (this.mensaje = ''), 5000);
        },
        error: (err) => {
          this.guardando = false;
          this.errorGuardar = err.error?.error || 'No se pudo crear el material.';
        },
      });
    }
  }

  eliminar(id: number) {
    if (confirm('¿Estás seguro de eliminar este ítem?')) {
      this.inventarioService.eliminarProducto(id).subscribe(() => {
        this.cargarInventario();
        this.cargarAlertas();
        this.mensaje = 'Eliminado exitosamente.';
        setTimeout(() => (this.mensaje = ''), 5000);
      });
    }
  }

  obtenerTextoAlerta(alerta: any): string {
    const prod = this.listaProductos.find((p) => p.id_producto === alerta.id_producto);
    if (!prod) return alerta.mensaje;

    return `Stock bajo: "${prod.nombre}" - ${prod.stock_actual}/${prod.stock_minimo} ${prod.unidad_medida}`;
  }
}
