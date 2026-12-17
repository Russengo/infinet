import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
@Injectable({
  providedIn: 'root',
})
export class InventarioService {
  private apiUrl =
    ['localhost', '127.0.0.1'].includes(window.location.hostname)
      ? 'http://localhost:3000/api'
      : 'https://proyectofinal-programacion.onrender.com/api';

  constructor(private http: HttpClient) {}

  private getHeaders(): HttpHeaders {
    const token = localStorage.getItem('token');
    return new HttpHeaders({
      Authorization: `Bearer ${token}`,
    });
  }

  // ===== INVENTARIO =====
  getProductos(): Observable<any> {
    return this.http.get(`${this.apiUrl}/inventario`, { headers: this.getHeaders() });
  }

  getMiStockCamioneta(): Observable<any[]> {
    return this.http.get<any[]>(`${this.apiUrl}/inventario/mi-stock`, {
      headers: this.getHeaders(),
    });
  }

  getStockTecnicos(): Observable<any[]> {
    return this.http.get<any[]>(`${this.apiUrl}/inventario/stock-tecnicos`, {
      headers: this.getHeaders(),
    });
  }

  cargarCamioneta(datos: {
    items: { id_producto: number; cantidad: number }[];
  }): Observable<any> {
    return this.http.post(`${this.apiUrl}/inventario/cargar-camioneta`, datos, {
      headers: this.getHeaders(),
    });
  }

  devolverDeposito(datos: { id_producto: number; cantidad: number }): Observable<any> {
    return this.http.post(`${this.apiUrl}/inventario/devolver-deposito`, datos, {
      headers: this.getHeaders(),
    });
  }

  crearProducto(producto: any): Observable<any> {
    return this.http.post(`${this.apiUrl}/inventario`, producto, { headers: this.getHeaders() });
  }

  actualizarProducto(id: number, producto: any): Observable<any> {
    return this.http.put(`${this.apiUrl}/inventario/${id}`, producto, {
      headers: this.getHeaders(),
    });
  }

  agregarStock(id: number, cantidad: number): Observable<any> {
    return this.http.post(
      `${this.apiUrl}/inventario/${id}/stock`,
      { cantidad },
      { headers: this.getHeaders() },
    );
  }

  eliminarProducto(id: number): Observable<any> {
    return this.http.delete(`${this.apiUrl}/inventario/${id}`, { headers: this.getHeaders() });
  }

  getAlertasStock(): Observable<any[]> {
    return this.http.get<any[]>(`${this.apiUrl}/alertas-stock`, { headers: this.getHeaders() });
  }

  resolverAlerta(id_alerta: number): Observable<any> {
    return this.http.put(
      `${this.apiUrl}/alertas-stock/${id_alerta}/resolver`,
      {},
      { headers: this.getHeaders() },
    );
  }
}
