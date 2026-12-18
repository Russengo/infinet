import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, forkJoin, map } from 'rxjs';
import { Cliente } from '../models/cliente';
import { OrdenTrabajo } from '../models/orden-trabajo';
import { Tecnico } from '../models/tecnico';

@Injectable({
  providedIn: 'root',
})
export class AtencionService {
  // ✅ Usar la misma lógica de detección que en AuthService
  private baseUrl = ['localhost', '127.0.0.1'].includes(window.location.hostname)
    ? 'http://localhost:3000/api' 
    : 'https://proyectofinal-programacion.onrender.com/api';

  private readonly ID_ROL_TECNICO = 2;

  constructor(private http: HttpClient) {}

  private getAuthHeaders(): HttpHeaders {
    const token = localStorage.getItem('token') || '';
    return new HttpHeaders().set('Authorization', `Bearer ${token}`);
  }

  createCliente(cliente: Omit<Cliente, 'id_cliente' | 'fecha_alta'>): Observable<Cliente> {
    const headers = this.getAuthHeaders();
    return this.http.post<Cliente>(`${this.baseUrl}/clientes`, cliente, { headers });
  }

  getClientes(): Observable<Cliente[]> {
    const headers = this.getAuthHeaders();
    return this.http.get<Cliente[]>(`${this.baseUrl}/clientes`, { headers });
  }
  createOrden(orden: Omit<OrdenTrabajo, 'id_orden' | 'fecha_creacion'>): Observable<OrdenTrabajo> {
    const headers = this.getAuthHeaders();
    return this.http.post<OrdenTrabajo>(`${this.baseUrl}/ordenes`, orden, { headers });
  }

  getMisOrdenes(idUsuarioAtencion: number): Observable<OrdenTrabajo[]> {
    const headers = this.getAuthHeaders();
    return this.http.get<OrdenTrabajo[]>(
      `${this.baseUrl}/ordenes?id_usuario_atencion=${idUsuarioAtencion}`,
      { headers }
    );
  }

  getTodasLasOrdenes(): Observable<OrdenTrabajo[]> {
    const headers = this.getAuthHeaders();
    return this.http.get<OrdenTrabajo[]>(`${this.baseUrl}/ordenes`, { headers });
  }

  getTecnicosDisponibles(): Observable<Tecnico[]> {
    const headers = this.getAuthHeaders();
    return this.http.get<Tecnico[]>(`${this.baseUrl}/ordenes/carga-trabajo`, { headers });
  }

  asignarTecnicoOrden(idOrden: number, idTecnico: number): Observable<{ orden: OrdenTrabajo }> {
    const headers = this.getAuthHeaders();
    return this.http.patch<{ orden: OrdenTrabajo }>(
      `${this.baseUrl}/ordenes/${idOrden}/asignar`,
      { id_tecnico: idTecnico },
      { headers }
    );
  }

  actualizarFechaVisita(
    idOrden: number,
    fecha_asignacion: string
  ): Observable<{ mensaje: string; orden: OrdenTrabajo }> {
    const headers = this.getAuthHeaders();
    return this.http.patch<{ mensaje: string; orden: OrdenTrabajo }>(
      `${this.baseUrl}/ordenes/${idOrden}/fecha-visita`,
      { fecha_asignacion },
      { headers }
    );
  }

  getOrdenesAsignadasATecnico(): Observable<OrdenTrabajo[]> {
    const headers = this.getAuthHeaders();
    return this.http.get<OrdenTrabajo[]>(`${this.baseUrl}/ordenes/tecnico`, { headers });
  }

  actualizarEstadoOrden(
    idOrden: number,
    datos: {
      estado: string;
      solucion_reclamo?: string;
      materiales?: { id_producto: number; cantidad_usada: number }[];
    }
  ): Observable<any> {
    const headers = this.getAuthHeaders();
    return this.http.patch(`${this.baseUrl}/ordenes/${idOrden}`, datos, { headers });
  }

  registrarVisitaSinRespuesta(idOrden: number, motivo?: string): Observable<any> {
    const headers = this.getAuthHeaders();
    return this.http.patch(
      `${this.baseUrl}/ordenes/${idOrden}/sin-respuesta`,
      { motivo },
      { headers }
    );
  }

  editarOrdenFinalizada(
    idOrden: number,
    datos: {
      solucion_reclamo: string;
      materiales: { id_producto: number; cantidad_usada: number }[];
    }
  ): Observable<{ mensaje: string }> {
    const headers = this.getAuthHeaders();
    return this.http.put<{ mensaje: string }>(
      `${this.baseUrl}/ordenes/${idOrden}/editar-finalizada`,
      datos,
      { headers }
    );
  }
}
