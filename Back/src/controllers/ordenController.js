import OrdenTrabajo from "../models/OrdenTrabajo.js";
import Usuario from "../models/Usuario.js";
import Cliente from "../models/Cliente.js";
import { Op, QueryTypes } from "sequelize";
import db from "../config/database.js"; //Imports para el inventario del terrrrnico
import StockTecnico from "../models/StockTecnico.js";

const ID_ROL_ADMIN = 1;
const ESTADOS_PENDIENTES = ["asignada", "en_proceso"];

const obtenerNotasVisitaSinRespuesta = (observaciones) =>
  String(observaciones || "")
    .split(/\r?\n/)
    .filter((linea) => linea.includes("Visita sin respuesta"));

const combinarObservacionesConVisitas = (historial, observacionesNuevas) => {
  const notasVisita = obtenerNotasVisitaSinRespuesta(historial);
  const nuevaObservacion =
    typeof observacionesNuevas === "string" ? observacionesNuevas.trim() : "";
  return [...notasVisita, nuevaObservacion].filter(Boolean).join("\n") || null;
};

const agregarNotaAlHistorial = (historial, nota) =>
  [String(historial || "").trim(), String(nota || "").trim()]
    .filter(Boolean)
    .join("\n") || null;

const fechaHoraLocal = (fecha) => {
  const partes = new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(fecha);
  const obtenerParte = (tipo) => partes.find((parte) => parte.type === tipo)?.value || "";
  return `${obtenerParte("day")}/${obtenerParte("month")}/${obtenerParte("year")} ${obtenerParte("hour")}:${obtenerParte("minute")}`;
};

async function obtenerMaterialesPorOrden(idsOrdenes, transaction) {
  const materialesPorOrden = new Map();
  if (idsOrdenes.length === 0) return materialesPorOrden;

  const materiales = await db.query(
    `SELECT mu.id_orden, mu.id_producto, p.nombre AS nombre_producto,
            p.unidad_medida, mu.cantidad_usada, mu.fecha_registro
     FROM materiales_usados AS mu
     LEFT JOIN inventario AS p ON p.id_producto = mu.id_producto
     WHERE mu.id_orden IN (:idsOrdenes)
     ORDER BY mu.fecha_registro ASC`,
    {
      replacements: { idsOrdenes },
      type: QueryTypes.SELECT,
      transaction,
    }
  );

  for (const material of materiales) {
    if (!materialesPorOrden.has(material.id_orden)) {
      materialesPorOrden.set(material.id_orden, []);
    }
    materialesPorOrden.get(material.id_orden).push(material);
  }

  return materialesPorOrden;
}

/**
 * @swagger
 * /api/ordenes:
 *   get:
 *     summary: Listar todas las órdenes (filtrado por usuario de atención)
 *     tags: [Órdenes de Trabajo]
 *     parameters:
 *       - in: query
 *         name: id_usuario_atencion
 *         schema:
 *           type: integer
 *         description: Filtrar órdenes por usuario de atención
 *     responses:
 *       200:
 *         description: Lista de órdenes con clientes y técnicos
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *       500:
 *         description: Fallo interno al listar órdenes
 *     security:
 *       - bearerAuth: []
 */
export const getOrdenes = async (req, res) => {
  try {
    const { id_usuario_atencion } = req.query;

    const whereClause = {};
    if (id_usuario_atencion) {
      whereClause.id_usuario_atencion = id_usuario_atencion;
    }

    const ordenesRaw = await OrdenTrabajo.findAll({
      where: whereClause,
      include: [
        {
          model: Cliente,
          as: "cliente",
          attributes: ["nombre", "apellido"],
        },
        {
          model: Usuario,
          as: "tecnico",
          attributes: ["nombre", "apellido"],
        },
        {
          model: Usuario,
          as: "atencion",
          attributes: ["nombre", "apellido", "email"],
          required: false,
        },
      ],
      order: [["id_orden", "DESC"]],
    });

    const materialesPorOrden = await obtenerMaterialesPorOrden(
      ordenesRaw.map((orden) => orden.id_orden)
    );

    const ordenes = ordenesRaw.map((o) => ({
      ...o.toJSON(),
      cliente_nombre: o.cliente?.nombre || "",
      cliente_apellido: o.cliente?.apellido || "",
      tecnico_nombre: o.tecnico
        ? `${o.tecnico.nombre} ${o.tecnico.apellido}`
        : null,
      creada_por_nombre: o.atencion
        ? `${o.atencion.nombre} ${o.atencion.apellido}`
        : null,
      creada_por_email: o.atencion?.email || null,
      materiales_usados: materialesPorOrden.get(o.id_orden) || [],
    }));

    res.json(ordenes);
  } catch (error) {
    console.error("Error al listar órdenes:", error);
    res.status(500).json({ error: "Fallo interno al listar órdenes." });
  }
};

/**
 * @swagger
 * /api/ordenes/tecnico:
 *   get:
 *     summary: Órdenes asignadas al técnico logueado (o todas para Admin)
 *     tags: [Órdenes de Trabajo]
 *     responses:
 *       200:
 *         description: Órdenes pendientes del técnico logueado
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *       500:
 *         description: Fallo interno al listar órdenes del técnico
 *     security:
 *       - bearerAuth: []
 */

export const getOrdenesTecnico = async (req, res) => {
  try {
    const id_usuario_logueado = Number(req.usuario.id);
    const id_rol_logueado = Number(req.usuario.id_rol);

    let whereClause = {};

    // Logica para el Master/Admin (ver todo) vs Tecnico (ver solo lo suyo)
    if (id_rol_logueado !== ID_ROL_ADMIN) {
      // Si NO es Admin, filtra estrictamente por el ID del técnico.
      whereClause.id_tecnico_asignado = id_usuario_logueado;
    }
    whereClause.estado = {
      [Op.in]:
        id_rol_logueado === ID_ROL_ADMIN
          ? ["pendiente", "asignada", "en_proceso"]
          : [...ESTADOS_PENDIENTES, "finalizada", "completada"],
    };

    const ordenesRaw = await OrdenTrabajo.findAll({
      where: whereClause,
      include: [
        {
          model: Cliente,
          as: "cliente",
          attributes: ["nombre", "apellido"],
        },

        {
          model: Usuario,
          as: "tecnico",
          attributes: ["nombre", "apellido"],
        },
      ],
      order: [["id_orden", "DESC"]],
    });

    const materialesPorOrden = await obtenerMaterialesPorOrden(
      ordenesRaw.map((orden) => orden.id_orden)
    );

    const ordenes = ordenesRaw.map((o) => ({
      ...o.toJSON(),
      cliente_nombre: o.cliente?.nombre || "",
      cliente_apellido: o.cliente?.apellido || "",
      tecnico_nombre: o.tecnico
        ? `${o.tecnico.nombre} ${o.tecnico.apellido}`
        : null,
      materiales_usados: materialesPorOrden.get(o.id_orden) || [],
    }));

    res.json(ordenes);
  } catch (error) {
    console.error("Error al listar órdenes del técnico/master:", error);
    res
      .status(500)
      .json({ error: "Fallo interno al listar órdenes del técnico." });
  }
};

// 2. Obtener la carga de trabajo de los técnicos (GET /api/ordenes/carga-trabajo)

/**
 * @swagger
 * /api/ordenes/carga-trabajo:
 *   get:
 *     summary: Carga de trabajo de todos los técnicos activos
 *     tags: [Órdenes de Trabajo]
 *     responses:
 *       200:
 *         description: Lista de técnicos con cantidad de órdenes pendientes
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *       500:
 *         description: Fallo interno al obtener carga de trabajo
 *     security:
 *       - bearerAuth: []
 */

export const getTecnicosCarga = async (req, res) => {
  try {
    // Primero, obtener todos los usuarios que son técnicos (id_rol = 2)
    const tecnicos = await Usuario.findAll({
      where: { id_rol: 2, estado: true }, // Solo técnicos activos
      attributes: ["id_usuario", "nombre", "apellido", "email"],
      raw: true,
    });

    // ordenes pendientes para cada tecnico
    const tecnicosConCarga = await Promise.all(
      tecnicos.map(async (tecnico) => {
        const conteo = await OrdenTrabajo.count({
          where: {
            id_tecnico_asignado: tecnico.id_usuario,
            estado: {
              [Op.in]: ESTADOS_PENDIENTES,
            },
          },
        });
        // Añadir el conteo al objeto técnico
        return {
          ...tecnico,
          ordenes_pendientes: conteo,
        };
      })
    );

    res.json(tecnicosConCarga);
  } catch (error) {
    console.error("Error al obtener carga de técnicos:", error);
    res
      .status(500)
      .json({ error: "Fallo interno al obtener la carga de trabajo." });
  }
};

/**
 * @swagger
 * /api/ordenes/{id}/asignar:
 *   patch:
 *     summary: Asignar un técnico a una orden pendiente
 *     tags: [Órdenes de Trabajo]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - id_tecnico
 *             properties:
 *               id_tecnico:
 *                 type: integer
 *     responses:
 *       200:
 *         description: Técnico asignado y orden actualizada
 *       400:
 *         description: ID inválido o técnico inactivo/inexistente
 *       404:
 *         description: Orden no encontrada
 *       409:
 *         description: Orden no asignable o carga máxima alcanzada
 *     security:
 *       - bearerAuth: []
 */
export const asignarTecnicoOrden = async (req, res) => {
  const idOrden = Number(req.params.id);
  const idTecnico = Number(req.body?.id_tecnico);

  if (!Number.isInteger(idOrden) || idOrden <= 0) {
    return res.status(400).json({ error: "El ID de la orden no es válido." });
  }
  if (!Number.isInteger(idTecnico) || idTecnico <= 0) {
    return res.status(400).json({ error: "Debe seleccionar un técnico válido." });
  }

  try {
    const ordenAsignada = await db.transaction(async (t) => {
      const orden = await OrdenTrabajo.findByPk(idOrden, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });

      if (!orden) {
        const error = new Error("Orden no encontrada.");
        error.statusCode = 404;
        throw error;
      }
      if (orden.estado !== "pendiente" || orden.id_tecnico_asignado) {
        const error = new Error("Solo se pueden asignar órdenes pendientes sin técnico.");
        error.statusCode = 409;
        throw error;
      }

      const tecnico = await Usuario.findOne({
        where: { id_usuario: idTecnico, id_rol: 2, estado: true },
        transaction: t,
        lock: t.LOCK.UPDATE,
      });

      if (!tecnico) {
        const error = new Error("El técnico no existe o no está activo.");
        error.statusCode = 400;
        throw error;
      }

      const ordenesPendientes = await OrdenTrabajo.count({
        where: {
          id_tecnico_asignado: idTecnico,
          estado: { [Op.in]: ESTADOS_PENDIENTES },
        },
        transaction: t,
      });
      if (ordenesPendientes >= 10) {
        const error = new Error("El técnico ya tiene la carga máxima de órdenes.");
        error.statusCode = 409;
        throw error;
      }

      await orden.update(
        {
          id_tecnico_asignado: idTecnico,
          estado: "asignada",
        },
        { transaction: t }
      );

      const ordenConRelaciones = await OrdenTrabajo.findByPk(idOrden, {
        include: [
          { model: Cliente, as: "cliente", attributes: ["nombre", "apellido"] },
          { model: Usuario, as: "tecnico", attributes: ["nombre", "apellido"] },
          {
            model: Usuario,
            as: "atencion",
            attributes: ["nombre", "apellido", "email"],
            required: false,
          },
        ],
        transaction: t,
      });

      return {
        ...ordenConRelaciones.toJSON(),
        cliente_nombre: ordenConRelaciones.cliente?.nombre || "",
        cliente_apellido: ordenConRelaciones.cliente?.apellido || "",
        tecnico_nombre: ordenConRelaciones.tecnico
          ? `${ordenConRelaciones.tecnico.nombre} ${ordenConRelaciones.tecnico.apellido}`
          : null,
        creada_por_nombre: ordenConRelaciones.atencion
          ? `${ordenConRelaciones.atencion.nombre} ${ordenConRelaciones.atencion.apellido}`
          : null,
        creada_por_email: ordenConRelaciones.atencion?.email || null,
        materiales_usados: [],
      };
    });

    res.json({
      mensaje: "Técnico asignado correctamente.",
      orden: ordenAsignada,
    });
  } catch (error) {
    console.error("Error al asignar técnico:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      error:
        statusCode === 500
          ? "No se pudo asignar el técnico a la orden."
          : error.message,
    });
  }
};

export const actualizarFechaVisita = async (req, res) => {
  const idOrden = Number(req.params.id);
  const fechaVisita = req.body?.fecha_asignacion;

  if (!Number.isInteger(idOrden) || idOrden <= 0) {
    return res.status(400).json({ error: "El ID de la orden no es válido." });
  }
  if (typeof fechaVisita !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fechaVisita)) {
    return res.status(400).json({ error: "La fecha de visita debe tener formato AAAA-MM-DD." });
  }

  const [año, mes, dia] = fechaVisita.split("-").map(Number);
  const fechaValidada = new Date(Date.UTC(año, mes - 1, dia));
  if (
    fechaValidada.getUTCFullYear() !== año ||
    fechaValidada.getUTCMonth() !== mes - 1 ||
    fechaValidada.getUTCDate() !== dia
  ) {
    return res.status(400).json({ error: "La fecha de visita no es válida." });
  }

  try {
    const ordenActualizada = await db.transaction(async (t) => {
      const orden = await OrdenTrabajo.findByPk(idOrden, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });

      if (!orden) {
        const error = new Error("Orden no encontrada.");
        error.statusCode = 404;
        throw error;
      }

      if (!["pendiente", "asignada", "en_proceso"].includes(orden.estado)) {
        const error = new Error("Solo se puede programar la visita de órdenes activas.");
        error.statusCode = 409;
        throw error;
      }

      // Mediodía UTC mantiene el día seleccionado al mostrarlo en la zona horaria local.
      const fechaParaGuardar = new Date(Date.UTC(año, mes - 1, dia, 12));
      await orden.update({ fecha_asignacion: fechaParaGuardar }, { transaction: t });
      return orden;
    });

    res.json({
      mensaje: "Fecha de visita actualizada correctamente.",
      orden: ordenActualizada,
    });
  } catch (error) {
    console.error("Error al actualizar fecha de visita:", error);
    res.status(error.statusCode || 500).json({
      error: error.statusCode ? error.message : "No se pudo actualizar la fecha de visita.",
    });
  }
};

/**
 * @swagger
 * /api/ordenes:
 *   post:
 *     summary: Crear nueva orden de trabajo
 *     tags: [Órdenes de Trabajo]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - id_cliente
 *               - tipo
 *               - descripcion
 *               - direccion_trabajo
 *             properties:
 *               id_cliente:
 *                 type: integer
 *                 example: 1
 *               id_tecnico_asignado:
 *                 type: integer
 *                 example: 2
 *               tipo:
 *                 type: string
 *                 example: "Instalación"
 *               descripcion:
 *                 type: string
 *                 example: "Nueva instalación"
 *               direccion_trabajo:
 *                 type: string
 *                 example: "Calle Falsa 123"
 *               fecha_asignacion:
 *                 type: string
 *                 format: date-time
 *     responses:
 *       201:
 *         description: Orden creada exitosamente
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 mensaje:
 *                   type: string
 *                 orden:
 *       400:
 *         description: Faltan datos obligatorios o técnico con carga máxima
 *       500:
 *         description: Fallo interno al crear orden
 *     security:
 *       - bearerAuth: []
 */

export const createOrden = async (req, res) => {
  try {
    const {
      id_cliente,
      id_tecnico_asignado,
      tipo,
      descripcion,
      direccion_trabajo,
      fecha_asignacion,
    } = req.body;

    const id_usuario_atencion = req.usuario.id;

    // campos obligatorios
    if (
      !id_cliente ||
      !tipo ||
      !descripcion ||
      !direccion_trabajo ||
      !id_usuario_atencion
    ) {
      return res
        .status(400)
        .json({ error: "Faltan datos de la orden o el usuario logueado." });
    }

    if (fecha_asignacion) {
      const fechaVisita = String(fecha_asignacion).slice(0, 10);
      const [año, mes, dia] = fechaVisita.split("-").map(Number);
      const fechaValidada = new Date(año, mes - 1, dia);
      const fechaActual = new Date();
      const fechaHoy = [
        fechaActual.getFullYear(),
        String(fechaActual.getMonth() + 1).padStart(2, "0"),
        String(fechaActual.getDate()).padStart(2, "0"),
      ].join("-");

      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(fechaVisita) ||
        Number.isNaN(fechaValidada.getTime()) ||
        fechaValidada.getFullYear() !== año ||
        fechaValidada.getMonth() !== mes - 1 ||
        fechaValidada.getDate() !== dia
      ) {
        return res.status(400).json({ error: "La Fecha de Visita no es válida." });
      }

      if (fechaVisita < fechaHoy) {
        return res
          .status(400)
          .json({ error: "La Fecha de Visita no puede ser anterior a hoy." });
      }
    }

    // Si se asigna un técnico, verifica su carga antes de crear la orden
    if (id_tecnico_asignado) {
      const ordenesAsignadas = await OrdenTrabajo.count({
        where: {
          id_tecnico_asignado: id_tecnico_asignado,
          estado: { [Op.in]: ["pendiente", "asignada"] }, // ajusta los estados si usas diferentes
        },
      });
      if (ordenesAsignadas >= 10) {
        return res
          .status(400)
          .json({
            error:
              "El técnico ya tiene la carga máxima de órdenes pendientes/asignadas.",
          });
      }
    }

    // Determinar el estado inicial: 'pendiente' si no se asigna técnico, 'asignada' si se asigna.
    const estadoInicial = id_tecnico_asignado ? "asignada" : "pendiente";

    const nuevaOrden = await OrdenTrabajo.create({
      id_cliente,
      id_usuario_atencion,
      id_tecnico_asignado: id_tecnico_asignado || null,
      tipo,
      descripcion,
      direccion_trabajo,
      estado: estadoInicial,
      fecha_asignacion: fecha_asignacion || null,
    });

    res.status(201).json({
      mensaje: "Orden creada exitosamente.",
      orden: {
        ...nuevaOrden.toJSON(),
        creada_por_email: req.usuario.email || null,
      },
    });
  } catch (error) {
    console.error("Error al crear orden:", error);
    res.status(500).json({ error: "Fallo interno al crear la orden." });
  }
};

/**
 * @swagger
 * /api/ordenes/{id}/sin-respuesta:
 *   patch:
 *     summary: Registrar una visita sin respuesta del cliente
 *     tags: [Órdenes de Trabajo]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID de la orden
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               motivo:
 *                 type: string
 *                 maxLength: 300
 *                 example: "Se tocó timbre, sin moradores"
 *     responses:
 *       200:
 *         description: Visita registrada y orden devuelta a estado asignada
 *       400:
 *         description: ID o motivo inválido
 *       403:
 *         description: Acceso denegado (no es el técnico asignado)
 *       500:
 *         description: Fallo interno al registrar la visita
 *     security:
 *       - bearerAuth: []
 */
export const registrarVisitaSinRespuesta = async (req, res) => {
  const idOrden = Number(req.params.id);
  const idTecnico = Number(req.usuario.id);
  const motivo = req.body?.motivo;

  if (!Number.isInteger(idOrden) || idOrden <= 0) {
    return res.status(400).json({ error: "El ID de la orden no es válido." });
  }
  if (motivo !== undefined && typeof motivo !== "string") {
    return res.status(400).json({ error: "El motivo debe ser un texto." });
  }
  if (typeof motivo === "string" && motivo.trim().length > 300) {
    return res.status(400).json({
      error: "El comentario no puede superar los 300 caracteres.",
    });
  }

  try {
    await db.transaction(async (t) => {
      const orden = await OrdenTrabajo.findByPk(idOrden, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });

      if (!orden) {
        const error = new Error("No se encontró la orden indicada.");
        error.statusCode = 404;
        throw error;
      }
      if (Number(orden.id_tecnico_asignado) !== idTecnico) {
        const error = new Error("La orden no está asignada a tu usuario.");
        error.statusCode = 403;
        throw error;
      }
      if (orden.estado !== "en_proceso") {
        const error = new Error(
          "Solo se puede registrar una visita sin respuesta para una orden en proceso."
        );
        error.statusCode = 409;
        throw error;
      }

      const fechaHora = fechaHoraLocal(new Date());
      const comentario = typeof motivo === "string" ? motivo.trim() : "";
      const nota = `[${fechaHora}] Visita sin respuesta${comentario ? `: ${comentario}` : ""}`;
      const historialActual = String(orden.solucion_reclamo || "").trim();

      await orden.update(
        {
          estado: "asignada",
          solucion_reclamo: [historialActual, nota].filter(Boolean).join("\n"),
        },
        { transaction: t }
      );
    });

    res.json({
      mensaje: "Visita sin respuesta registrada. La orden volvió a estado asignada.",
    });
  } catch (error) {
    console.error("Error al registrar visita sin respuesta:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      error:
        statusCode === 500
          ? "No se pudo registrar la visita sin respuesta."
          : error.message,
    });
  }
};

// Actualizar estado de orden

/**
 * @swagger
 * /api/ordenes/{id}:
 *   patch:
 *     summary: Actualizar estado de orden (solo técnico asignado)
 *     tags: [Órdenes de Trabajo]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID de la orden a actualizar
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - estado
 *             properties:
 *               estado:
 *                 type: string
 *                 enum: ["en_proceso", "finalizada", "cancelada"]
 *               solucion_reclamo:
 *                 type: string
 *                 example: "Reclamo resuelto instalando nuevo router"
 *               materiales:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required:
 *                     - id_producto
 *                     - cantidad_usada
 *                   properties:
 *                     id_producto:
 *                       type: integer
 *                       example: 1
 *                     cantidad_usada:
 *                       type: integer
 *                       example: 2
 *     responses:
 *       200:
 *         description: Estado actualizado y stock descontado exitosamente
 *       400:
 *         description: Estado inválido o datos faltantes
 *       403:
 *         description: Acceso denegado (no es el técnico asignado)
 *       500:
 *         description: Fallo interno al actualizar estado
 *     security:
 *       - bearerAuth: []
 */
export const updateEstadoOrden = async (req, res) => {
  try {
    const { id } = req.params;
    const { estado, solucion_reclamo, materiales } = req.body;
    const idUsuario = Number(req.usuario.id);
    const idRol = Number(req.usuario.id_rol);

    let estadoNormalizado = estado === "completada" ? "finalizada" : estado;

    const ESTADOS_PERMITIDOS = ["en_proceso", "finalizada", "cancelada"];
    if (!estadoNormalizado || !ESTADOS_PERMITIDOS.includes(estadoNormalizado)) {
      return res.status(400).json({
        error:
          "Estado no válido o no proporcionado. Debe ser: en_proceso, finalizada o cancelada.",
      });
    }

    const datosAActualizar = { estado: estadoNormalizado };

    //Estados
    if (estadoNormalizado === "finalizada") {
      // 1. Validación de Solución
      if (typeof solucion_reclamo !== "string" || solucion_reclamo.trim().length < 5) {
        return res.status(400).json({
          error:
            "La solución del reclamo es obligatoria para finalizar la orden.",
        });
      }
      if (materiales !== undefined && !Array.isArray(materiales)) {
        return res.status(400).json({
          error: "Los materiales deben enviarse como un arreglo.",
        });
      }
      datosAActualizar.solucion_reclamo =
        `[${fechaHoraLocal(new Date())}] Trabajo finalizado: ${solucion_reclamo.trim()}`;
      datosAActualizar.fecha_finalizacion = new Date(); // Usamos fecha actual de JS, Sequelize la formatea
    }
    if (estadoNormalizado === "en_proceso") {
      datosAActualizar.fecha_inicio = new Date();
    }
    if (estadoNormalizado === "cancelada") {
      if (
        solucion_reclamo !== undefined &&
        typeof solucion_reclamo !== "string"
      ) {
        return res.status(400).json({
          error: "El motivo de cancelación debe ser un texto.",
        });
      }
      if (typeof solucion_reclamo === "string" && solucion_reclamo.trim().length > 300) {
        return res.status(400).json({
          error: "El motivo de cancelación no puede superar los 300 caracteres.",
        });
      }
      datosAActualizar.fecha_finalizacion = new Date();
      const motivo =
        typeof solucion_reclamo === "string" ? solucion_reclamo.trim() : "";
      datosAActualizar.solucion_reclamo =
        `[${fechaHoraLocal(new Date())}] Cancelada${motivo ? `: ${motivo}` : ""}`;
    }

    await db.transaction(async (t) => {
      const orden = await OrdenTrabajo.findByPk(id, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });

      if (!orden) {
        const error = new Error(
          "No se encontró la orden indicada."
        );
        error.statusCode = 404;
        throw error;
      }

      if (
        idRol !== ID_ROL_ADMIN &&
        Number(orden.id_tecnico_asignado) !== idUsuario
      ) {
        const error = new Error(
          "Acceso denegado. La orden no está asignada a tu usuario."
        );
        error.statusCode = 403;
        throw error;
      }

      if (estadoNormalizado === "finalizada" || estadoNormalizado === "cancelada") {
        datosAActualizar.solucion_reclamo = agregarNotaAlHistorial(
          orden.solucion_reclamo,
          datosAActualizar.solucion_reclamo
        );
      }

      const idTecnico = Number(orden.id_tecnico_asignado);
      if (!Number.isInteger(idTecnico) || idTecnico <= 0) {
        const error = new Error("La orden no tiene un técnico asignado.");
        error.statusCode = 400;
        throw error;
      }

      await orden.update(datosAActualizar, { transaction: t });

      if (estadoNormalizado === "finalizada") {
        const cantidades = new Map();
        for (const item of materiales || []) {
          const idProducto = Number(item?.id_producto);
          const cantidadUsada = Number(item?.cantidad_usada);
          if (
            !Number.isInteger(idProducto) ||
            idProducto <= 0 ||
            !Number.isInteger(cantidadUsada) ||
            cantidadUsada <= 0
          ) {
            const error = new Error(
              "Los materiales deben tener un id_producto válido y una cantidad_usada mayor a cero."
            );
            error.statusCode = 400;
            throw error;
          }
          cantidades.set(
            idProducto,
            (cantidades.get(idProducto) || 0) + cantidadUsada
          );
        }

        const idsProductos = [...cantidades.keys()].sort((a, b) => a - b);
        const productosActivos = idsProductos.length
          ? await db.query(
              `SELECT id_producto FROM inventario
               WHERE id_producto IN (:idsProductos) AND activo = 1
               FOR UPDATE`,
              {
                replacements: { idsProductos },
                type: QueryTypes.SELECT,
                transaction: t,
              }
            )
          : [];
        const productosActivosIds = new Set(
          productosActivos.map((producto) => Number(producto.id_producto))
        );

        for (const idProducto of idsProductos) {
          if (!productosActivosIds.has(idProducto)) {
            const error = new Error(
              `No existe un producto activo con id_producto ${idProducto}.`
            );
            error.statusCode = 400;
            throw error;
          }

          const stockTecnico = await StockTecnico.findOne({
            where: { id_tecnico: idTecnico, id_producto: idProducto },
            transaction: t,
            lock: t.LOCK.UPDATE,
          });
          const stockDisponible = Number(stockTecnico?.cantidad || 0);
          const cantidadUsada = cantidades.get(idProducto);

          if (stockDisponible < cantidadUsada) {
            const error = new Error(
              `Stock insuficiente en la camioneta para el producto ${idProducto}. Disponible: ${stockDisponible}, requerido: ${cantidadUsada}.`
            );
            error.statusCode = 400;
            throw error;
          }

          await stockTecnico.update(
            { cantidad: stockDisponible - cantidadUsada },
            { transaction: t }
          );

          await db.query(
            `INSERT INTO materiales_usados (id_orden, id_producto, cantidad_usada, fecha_registro)
             VALUES (?, ?, ?, NOW())`,
            {
              replacements: [id, idProducto, cantidadUsada],
              type: QueryTypes.INSERT,
              transaction: t,
            }
          );
        }
      }
    });

    res.json({
      mensaje: "Estado de orden actualizado exitosamente.",
    });
  } catch (error) {
    console.error("Error al actualizar estado:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      error:
        statusCode === 500
          ? "Fallo interno al actualizar el estado de la orden."
          : error.message,
    });
  }
};

export const editarOrdenFinalizada = async (req, res) => {
  const { id } = req.params;
  const { solucion_reclamo, materiales } = req.body || {};
  const idUsuario = Number(req.usuario.id);
  const idRol = Number(req.usuario.id_rol);

  if (typeof solucion_reclamo !== "string" || solucion_reclamo.trim().length < 5) {
    return res.status(400).json({
      error: "La solución del reclamo debe tener al menos 5 caracteres.",
    });
  }

  if (!Array.isArray(materiales)) {
    return res.status(400).json({
      error: "La lista de materiales es obligatoria y debe ser un arreglo.",
    });
  }

  try {
    await db.transaction(async (t) => {
      const orden = await OrdenTrabajo.findByPk(id, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });

      if (!orden) {
        const error = new Error("No se encontró la orden indicada.");
        error.statusCode = 404;
        throw error;
      }

      if (!["finalizada", "completada"].includes(orden.estado)) {
        const error = new Error("Solo se pueden editar órdenes finalizadas.");
        error.statusCode = 400;
        throw error;
      }

      if (
        idRol !== ID_ROL_ADMIN &&
        Number(orden.id_tecnico_asignado) !== idUsuario
      ) {
        const error = new Error(
          "Solo el técnico asignado o un usuario Master puede editar esta orden."
        );
        error.statusCode = 403;
        throw error;
      }

      const materialesAnteriores = await db.query(
        `SELECT id_producto, cantidad_usada
         FROM materiales_usados
         WHERE id_orden = ?
         FOR UPDATE`,
        {
          replacements: [id],
          type: QueryTypes.SELECT,
          transaction: t,
        }
      );

      const cantidadesAnteriores = new Map();
      for (const material of materialesAnteriores) {
        const idProducto = Number(material.id_producto);
        const cantidad = Number(material.cantidad_usada);
        cantidadesAnteriores.set(
          idProducto,
          (cantidadesAnteriores.get(idProducto) || 0) + cantidad
        );
      }

      const cantidadesNuevas = new Map();
      for (const material of materiales) {
        const idProducto = Number(material?.id_producto);
        const cantidad = Number(material?.cantidad_usada);
        if (
          !Number.isInteger(idProducto) ||
          idProducto <= 0 ||
          !Number.isInteger(cantidad) ||
          cantidad <= 0
        ) {
          const error = new Error(
            "Cada material debe incluir un id_producto válido y una cantidad_usada entera mayor a cero."
          );
          error.statusCode = 400;
          throw error;
        }
        cantidadesNuevas.set(
          idProducto,
          (cantidadesNuevas.get(idProducto) || 0) + cantidad
        );
      }

      const idsProductos = [
        ...new Set([
          ...cantidadesAnteriores.keys(),
          ...cantidadesNuevas.keys(),
        ]),
      ].sort((a, b) => a - b);
      const idTecnico = Number(orden.id_tecnico_asignado);
      const productos = idsProductos.length
        ? await db.query(
            `SELECT id_producto, activo
             FROM inventario
             WHERE id_producto IN (:idsProductos)
             FOR UPDATE`,
            {
              replacements: { idsProductos },
              type: QueryTypes.SELECT,
              transaction: t,
            }
          )
        : [];
      const productosPorId = new Map(
        productos.map((producto) => [Number(producto.id_producto), producto])
      );

      for (const idProducto of idsProductos) {
        if (!productosPorId.has(idProducto)) {
          const error = new Error(
            `No se encontró el producto ${idProducto} para reconciliar el stock.`
          );
          error.statusCode = 400;
          throw error;
        }
      }

      for (const idProducto of idsProductos) {
        const anterior = cantidadesAnteriores.get(idProducto) || 0;
        const nuevo = cantidadesNuevas.get(idProducto) || 0;
        const diferencia = nuevo - anterior;
        if (diferencia === 0) continue;

        const producto = productosPorId.get(idProducto);
        if (!Number.isInteger(idTecnico) || idTecnico <= 0) {
          const error = new Error(
            "La orden no tiene un técnico asignado para ajustar el stock."
          );
          error.statusCode = 400;
          throw error;
        }
        const stockTecnico = await StockTecnico.findOne({
          where: { id_tecnico: idTecnico, id_producto: idProducto },
          transaction: t,
          lock: t.LOCK.UPDATE,
        });
        if (diferencia > 0) {
          if (Number(producto.activo) !== 1) {
            const error = new Error(
              `El producto ${idProducto} está inactivo y no puede agregarse a la orden.`
            );
            error.statusCode = 400;
            throw error;
          }
          const stockDisponible = Number(stockTecnico?.cantidad || 0);
          if (stockDisponible < diferencia) {
            const error = new Error(
              `Stock insuficiente en la camioneta para el producto ${idProducto}. Disponible: ${stockDisponible}, requerido: ${diferencia}.`
            );
            error.statusCode = 400;
            throw error;
          }

          await stockTecnico.update(
            { cantidad: stockDisponible - diferencia },
            { transaction: t }
          );
        } else {
          const cantidadDevuelta = Math.abs(diferencia);
          if (stockTecnico) {
            await stockTecnico.update(
              { cantidad: Number(stockTecnico.cantidad) + cantidadDevuelta },
              { transaction: t }
            );
          } else {
            await StockTecnico.create(
              {
                id_tecnico: idTecnico,
                id_producto: idProducto,
                cantidad: cantidadDevuelta,
              },
              { transaction: t }
            );
          }
        }
      }

      await db.query("DELETE FROM materiales_usados WHERE id_orden = ?", {
        replacements: [id],
        type: QueryTypes.DELETE,
        transaction: t,
      });

      for (const [idProducto, cantidad] of cantidadesNuevas) {
        await db.query(
          `INSERT INTO materiales_usados
             (id_orden, id_producto, cantidad_usada, fecha_registro)
           VALUES (?, ?, ?, NOW())`,
          {
            replacements: [id, idProducto, cantidad],
            type: QueryTypes.INSERT,
            transaction: t,
          }
        );
      }

      await orden.update(
        {
          solucion_reclamo: combinarObservacionesConVisitas(
            orden.solucion_reclamo,
            solucion_reclamo
          ),
        },
        { transaction: t }
      );
    });

    res.json({ mensaje: "Orden finalizada actualizada correctamente." });
  } catch (error) {
    console.error("Error al editar orden finalizada:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      error:
        statusCode === 500
          ? "Fallo interno al editar la orden finalizada."
          : error.message,
    });
  }
};
