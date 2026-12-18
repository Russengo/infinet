import { Op, QueryTypes } from "sequelize";
import Cliente from "../models/Cliente.js";
import OrdenTrabajo from "../models/OrdenTrabajo.js";
import Inventario from "../models/inventario.js";
import Usuario from "../models/Usuario.js";
import sequelize from "../config/database.js";

const ESTADOS_ORDEN_ABIERTA = ["pendiente", "asignada", "en_proceso"];

const whereStockBajo = () => ({
  [Op.and]: [
    { activo: true },
    sequelize.where(
      sequelize.col("stock_actual"),
      Op.lte,
      sequelize.col("stock_minimo")
    ),
  ],
});

// ================== MÉTRICAS  ==================
// MASTER (rol 1)
export const getMetricasMaster = async (req, res) => {
  try {
    const totalClientes = await Cliente.count();
    const totalUsuarios = await Usuario.count();

    const ordenesPorEstado = await OrdenTrabajo.findAll({
      attributes: [
        "estado",
        [sequelize.fn("COUNT", sequelize.col("id_orden")), "cantidad"],
      ],
      group: ["estado"],
    });

    const reclamosAbiertos = await OrdenTrabajo.count({
      where: { tipo: "reclamo", estado: "pendiente" },
    });

    const stockBajo = await Inventario.count({
      where: whereStockBajo(),
    });

    const instalacionesPendientes = await OrdenTrabajo.count({
      where: { tipo: "instalacion", estado: "pendiente" },
    });

    res.json({
      totalClientes,
      totalUsuarios,
      ordenesPorEstado,
      reclamosAbiertos,
      stockBajo,
      instalacionesPendientes,
    });
  } catch (error) {
    console.error("Error métricas master:", error);
    res.status(500).json({ error: "Error al obtener métricas master." });
  }
};

// TÉCNICO (rol 2)
export const getMetricasTecnico = async (req, res) => {
  try {
    const idTecnico = req.usuario.id;

    const ordenesPorEstado = await OrdenTrabajo.findAll({
      attributes: [
        "estado",
        [sequelize.fn("COUNT", sequelize.col("id_orden")), "cantidad"],
      ],
      where: {
        id_tecnico_asignado: idTecnico,
      },
      group: ["estado"],
    });

    const reclamosPendientes = await OrdenTrabajo.count({
      where: {
        id_tecnico_asignado: idTecnico,
        tipo: "reclamo",
        estado: { [Op.in]: ["asignada", "en_proceso"] },
      },
    });

    const instalacionesPendientes = await OrdenTrabajo.count({
      where: {
        id_tecnico_asignado: idTecnico,
        tipo: "instalacion",
        estado: "pendiente",
      },
    });

    const ordenesPendientes = await OrdenTrabajo.count({
      where: {
        id_tecnico_asignado: idTecnico,
        estado: "pendiente",
      },
    });

    res.json({
      ordenesPorEstado,
      ordenesPendientes,
      reclamosPendientes,
      instalacionesPendientes,
    });
  } catch (error) {
    console.error("Error métricas técnico:", error);
    res.status(500).json({ error: "Error al obtener métricas técnico." });
  }
};

// ATENCIÓN (rol 3)
export const getMetricasAtencion = async (req, res) => {
  try {
    const totalClientes = await Cliente.count();

    const reclamosAbiertos = await OrdenTrabajo.count({
      where: { tipo: "reclamo", estado: { [Op.in]: ESTADOS_ORDEN_ABIERTA } },
    });

    const nuevasSolicitudes = await OrdenTrabajo.count({
      where: {
        tipo: "instalacion",
        estado: { [Op.in]: ESTADOS_ORDEN_ABIERTA },
      },
    });

    res.json({
      totalClientes,
      reclamosAbiertos,
      nuevasSolicitudes,
    });
  } catch (error) {
    console.error("Error métricas atención:", error);
    res.status(500).json({ error: "Error al obtener métricas atención." });
  }
};

// ================== DETALLES MASTER ==================
export const getClientesMasterDetalle = async (req, res) => {
  try {
    const clientes = await Cliente.findAll({
      order: [["id_cliente", "DESC"]],
    });
    res.json(clientes);
  } catch (error) {
    console.error("Error detalle clientes master:", error);
    res.status(500).json({ error: "Error al obtener clientes." });
  }
};
export const getUsuariosMasterDetalle = async (req, res) => {
  try {
    const usuarios = await Usuario.findAll({
      order: [["id_usuario", "DESC"]],
    });
    res.json(usuarios);
  } catch (error) {
    console.error("Error detalle usuarios master:", error);
    res.status(500).json({ error: "Error al obtener usuarios." });
  }
};

export const getOrdenesTotales = async (req, res) => {
  try {
    const ordenes = await OrdenTrabajo.findAll({
      include: [
        {
          model: Cliente,
          as: "cliente",
        },
        {
          model: Usuario,
          as: "tecnico",
          attributes: ["nombre", "apellido"],
        },
      ],
      order: [["id_orden", "DESC"]],
    });

    res.json(ordenes);
  } catch (error) {
    console.error("Error cargando todas las órdenes:", error);
    res.status(500).json({ error: "Error al obtener todas las órdenes" });
  }
};

export const getOrdenesAbiertasMasterDetalle = async (req, res) => {
  try {
    const ordenes = await OrdenTrabajo.findAll({
      where: { tipo: "instalacion", estado: "pendiente" },
      include: [
        { model: Cliente, as: "cliente", attributes: ["nombre", "apellido"] },
      ],
      order: [["id_orden", "DESC"]],
    });
    res.json(ordenes);
  } catch (error) {
    console.error("Error detalle órdenes abiertas master:", error);
    res.status(500).json({ error: "Error al obtener órdenes abiertas." });
  }
};

export const getReclamosAbiertosMasterDetalle = async (req, res) => {
  try {
    const reclamos = await OrdenTrabajo.findAll({
      where: { tipo: "reclamo", estado: "pendiente" },
      include: [
        { model: Cliente, as: "cliente", attributes: ["nombre", "apellido"] },
      ],
      order: [["id_orden", "DESC"]],
    });
    res.json(reclamos);
  } catch (error) {
    console.error("Error detalle reclamos abiertos master:", error);
    res.status(500).json({ error: "Error al obtener reclamos abiertos." });
  }
};

export const getStockBajoMasterDetalle = async (req, res) => {
  try {
    const items = await Inventario.findAll({
      where: whereStockBajo(),
      order: [["id_producto", "DESC"]],
    });
    res.json(items);
  } catch (error) {
    console.error("Error detalle stock bajo master:", error);
    res.status(500).json({ error: "Error al obtener stock bajo." });
  }
};

// ================== DETALLES TÉCNICO ==================
export const getOrdenesTecnicoDetalle = async (req, res) => {
  try {
    const idTecnico = req.usuario.id;
    const ordenesRaw = await OrdenTrabajo.findAll({
      where: { id_tecnico_asignado: idTecnico },
      include: [
        {
          model: Usuario,
          as: "tecnico",
          attributes: ["nombre", "apellido"],
        },
      ],
      order: [["id_orden", "DESC"]],
    });
    const idsOrdenes = ordenesRaw.map((orden) => orden.id_orden);
    const materialesPorOrden = new Map();

    if (idsOrdenes.length > 0) {
      const materiales = await sequelize.query(
        `SELECT mu.id_orden, mu.id_producto, p.nombre AS nombre_producto,
                p.unidad_medida, mu.cantidad_usada, mu.fecha_registro
         FROM materiales_usados AS mu
         LEFT JOIN inventario AS p ON p.id_producto = mu.id_producto
         WHERE mu.id_orden IN (:idsOrdenes)
         ORDER BY mu.fecha_registro ASC`,
        {
          replacements: { idsOrdenes },
          type: QueryTypes.SELECT,
        }
      );

      for (const material of materiales) {
        if (!materialesPorOrden.has(material.id_orden)) {
          materialesPorOrden.set(material.id_orden, []);
        }
        materialesPorOrden.get(material.id_orden).push(material);
      }
    }

    const ordenes = ordenesRaw.map((orden) => ({
      ...orden.toJSON(),
      tecnico_nombre: orden.tecnico
        ? `${orden.tecnico.nombre} ${orden.tecnico.apellido}`
        : null,
      materiales_usados: materialesPorOrden.get(orden.id_orden) || [],
    }));
    res.json(ordenes);
  } catch (error) {
    console.error("Error detalle órdenes técnico:", error);
    res.status(500).json({ error: "Error al obtener órdenes del técnico." });
  }
};

export const getReclamosTecnicoDetalle = async (req, res) => {
  try {
    const idTecnico = req.usuario.id;
    const reclamos = await OrdenTrabajo.findAll({
      where: {
        id_tecnico_asignado: idTecnico,
        tipo: "reclamo",
        estado: { [Op.in]: ["asignada", "en_proceso"] },
      },
      order: [["id_orden", "DESC"]],
    });
    res.json(reclamos);
  } catch (error) {
    console.error("Error detalle reclamos técnico:", error);
    res.status(500).json({ error: "Error al obtener reclamos del técnico." });
  }
};

// ================== DETALLES ATENCIÓN ==================
export const getReclamosAtencionDetalle = async (req, res) => {
  try {
    const reclamos = await OrdenTrabajo.findAll({
      where: {
        tipo: "reclamo",
        estado: { [Op.in]: ESTADOS_ORDEN_ABIERTA },
      },
      include: [
        { model: Cliente, as: "cliente", attributes: ["nombre", "apellido"] },
      ],
      order: [["id_orden", "DESC"]],
    });
    res.json(reclamos);
  } catch (error) {
    console.error("Error detalle reclamos atención:", error);
    res.status(500).json({ error: "Error al obtener reclamos de atención." });
  }
};

export const getSolicitudesPendientesAtencion = async (req, res) => {
  try {
    const solicitudes = await OrdenTrabajo.findAll({
      where: {
        tipo: "instalacion",
        estado: { [Op.in]: ESTADOS_ORDEN_ABIERTA },
      },
      include: [
        { model: Cliente, as: "cliente", attributes: ["nombre", "apellido"] },
      ],
      order: [["id_orden", "DESC"]],
    });
    res.json(solicitudes);
  } catch (error) {
    console.error("Error detalle solicitudes pendientes atención:", error);
    res.status(500).json({ error: "Error al obtener solicitudes pendientes." });
  }
};

export const getSolicitudesAsignadasAtencion = async (req, res) => {
  try {
    const solicitudes = await OrdenTrabajo.findAll({
      where: { tipo: "instalacion", estado: "asignada" },
      include: [
        { model: Cliente, as: "cliente", attributes: ["nombre", "apellido"] },
      ],
      order: [["id_orden", "DESC"]],
    });
    res.json(solicitudes);
  } catch (error) {
    console.error("Error detalle solicitudes asignadas atención:", error);
    res.status(500).json({ error: "Error al obtener solicitudes asignadas." });
  }
};