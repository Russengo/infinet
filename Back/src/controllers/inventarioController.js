import db from "../config/database.js";
import { Op, QueryTypes } from "sequelize";
import Inventario from "../models/inventario.js";
import StockTecnico from "../models/StockTecnico.js";
import Usuario from "../models/Usuario.js";

// 1. LISTAR (GET)

/**
 * @swagger
 * /api/inventario:
 *   get:
 *     summary: Listar todos los productos activos del inventario
 *     tags: [Inventario]
 *     responses:
 *       200:
 *         description: Lista de productos activos en inventario
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *       500:
 *         description: Error interno del servidor
 *     security:
 *       - bearerAuth: []
 */

export const getInventario = async (req, res) => {
  try {
    // Devolvemos los datos limpios
    const results = await db.query(
      "SELECT * FROM inventario WHERE activo = 1 ORDER BY id_producto DESC",
      {
        type: QueryTypes.SELECT,
      },
    );
    res.json(results);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
};

/**
 * @swagger
 * /api/inventario/mi-stock:
 *   get:
 *     summary: Obtener los productos cargados en la camioneta del técnico autenticado
 *     tags: [Inventario]
 *     responses:
 *       200:
 *         description: Productos activos y cantidades disponibles en la camioneta
 *       403:
 *         description: Acceso exclusivo para técnicos
 *     security:
 *       - bearerAuth: []
 */
export const getMiStockTecnico = async (req, res) => {
  try {
    const productos = await db.query(
      `SELECT i.id_producto, i.nombre, i.descripcion, i.unidad_medida,
              COALESCE(st.cantidad, 0) AS cantidad
       FROM inventario AS i
       LEFT JOIN stock_tecnico AS st
         ON st.id_producto = i.id_producto AND st.id_tecnico = :idTecnico
       WHERE i.activo = 1
       ORDER BY i.id_producto DESC`,
      {
        replacements: { idTecnico: req.usuario.id },
        type: QueryTypes.SELECT,
      },
    );
    res.json(productos);
  } catch (error) {
    console.error("Error al obtener el stock de la camioneta:", error);
    res.status(500).json({ error: "No se pudo obtener el stock de la camioneta." });
  }
};

/**
 * @swagger
 * /api/inventario/stock-tecnicos:
 *   get:
 *     summary: Consultar el stock agrupado de todos los técnicos
 *     tags: [Inventario]
 *     responses:
 *       200:
 *         description: Técnicos con sus productos en camioneta, incluso si no tienen stock cargado
 *       403:
 *         description: Acceso exclusivo para Master
 *     security:
 *       - bearerAuth: []
 */
export const getStockTecnicos = async (req, res) => {
  try {
    const tecnicos = await Usuario.findAll({
      where: { id_rol: 2 },
      attributes: ["id_usuario", "nombre", "apellido"],
      order: [["id_usuario", "DESC"]],
    });
    const registros = await StockTecnico.findAll({
      where: { cantidad: { [Op.gt]: 0 } },
      include: [
        {
          model: Usuario,
          as: "tecnico",
          attributes: ["nombre", "apellido"],
          required: true,
        },
        {
          model: Inventario,
          as: "producto",
          attributes: ["nombre", "unidad_medida"],
          required: true,
        },
      ],
      order: [["id", "DESC"]],
    });

    const porTecnico = new Map(
      tecnicos.map((tecnico) => [
        Number(tecnico.id_usuario),
        {
          id_tecnico: tecnico.id_usuario,
          tecnico_nombre: `${tecnico.nombre} ${tecnico.apellido}`,
          productos: [],
        },
      ]),
    );

    for (const registro of registros) {
      const datos = registro.toJSON();
      const tecnico = porTecnico.get(Number(datos.id_tecnico));
      if (tecnico) {
        const productoExistente = tecnico.productos.find(
          (producto) => Number(producto.id_producto) === Number(datos.id_producto),
        );
        if (productoExistente) {
          productoExistente.cantidad =
            Number(productoExistente.cantidad) + Number(datos.cantidad);
        } else {
          tecnico.productos.push({
            id_producto: datos.id_producto,
            producto_nombre: datos.producto.nombre,
            cantidad: datos.cantidad,
            unidad_medida: datos.producto.unidad_medida,
          });
        }
      }
    }

    res.json([...porTecnico.values()]);
  } catch (error) {
    console.error("Error al consultar el stock de las camionetas:", error);
    res.status(500).json({
      error: error.message || "No se pudo consultar el stock de las camionetas.",
    });
  }
};

/**
 * @swagger
 * /api/inventario/cargar-camioneta:
 *   post:
 *     summary: Transferir productos del depósito central a la camioneta del técnico
 *     tags: [Inventario]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [items]
 *             properties:
 *               items:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required: [id_producto, cantidad]
 *                   properties:
 *                     id_producto:
 *                       type: integer
 *                     cantidad:
 *                       type: integer
 *     responses:
 *       200:
 *         description: Stock transferido correctamente
 *       400:
 *         description: Datos inválidos o stock insuficiente en el depósito
 *       403:
 *         description: Acceso exclusivo para técnicos
 *     security:
 *       - bearerAuth: []
 */
export const cargarStockCamioneta = async (req, res) => {
  const idTecnico = Number(req.usuario.id);
  const articulos = Array.isArray(req.body?.items)
    ? req.body.items
    : [{ id_producto: req.body?.id_producto, cantidad: req.body?.cantidad }];

  if (articulos.length === 0) {
    return res.status(400).json({
      error: "Agrega al menos un producto para cargar en la camioneta.",
    });
  }

  const cantidades = new Map();
  for (const articulo of articulos) {
    const idProducto = Number(articulo?.id_producto);
    const cantidad = Number(articulo?.cantidad);
    if (
      !Number.isInteger(idProducto) ||
      idProducto <= 0 ||
      !Number.isInteger(cantidad) ||
      cantidad <= 0
    ) {
      return res.status(400).json({
        error: "Cada producto debe tener un id_producto válido y una cantidad entera mayor a cero.",
      });
    }
    cantidades.set(idProducto, (cantidades.get(idProducto) || 0) + cantidad);
  }

  const idsProductos = [...cantidades.keys()].sort((a, b) => a - b);

  try {
    const resultado = await db.transaction(async (t) => {
      const productos = await Inventario.findAll({
        where: { id_producto: { [Op.in]: idsProductos } },
        order: [["id_producto", "ASC"]],
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      const productosPorId = new Map(
        productos.map((producto) => [Number(producto.id_producto), producto])
      );

      for (const idProducto of idsProductos) {
        const producto = productosPorId.get(idProducto);
        if (!producto || Number(producto.activo) !== 1) {
          const error = new Error(
            `No existe un producto activo con id_producto ${idProducto}.`
          );
          error.statusCode = 400;
          throw error;
        }

        const stockDeposito = Number(producto.stock_actual);
        const cantidad = cantidades.get(idProducto);
        if (stockDeposito < cantidad) {
          const error = new Error(
            `Stock insuficiente en el depósito para el producto ${idProducto}. Disponible: ${stockDeposito}, solicitado: ${cantidad}.`
          );
          error.statusCode = 400;
          throw error;
        }
      }

      const stockCamioneta = [];
      for (const idProducto of idsProductos) {
        const producto = productosPorId.get(idProducto);
        const cantidad = cantidades.get(idProducto);
        const stockDeposito = Number(producto.stock_actual);
        const stockTecnico = await StockTecnico.findOne({
          where: { id_tecnico: idTecnico, id_producto: idProducto },
          transaction: t,
          lock: t.LOCK.UPDATE,
        });
        const cantidadCamioneta = Number(stockTecnico?.cantidad || 0);

        await producto.update(
          { stock_actual: stockDeposito - cantidad },
          { transaction: t },
        );

        if (stockTecnico) {
          await stockTecnico.update(
            { cantidad: cantidadCamioneta + cantidad },
            { transaction: t },
          );
        } else {
          await StockTecnico.create(
            { id_tecnico: idTecnico, id_producto: idProducto, cantidad },
            { transaction: t },
          );
        }

        stockCamioneta.push({
          id_producto: idProducto,
          stock_deposito: stockDeposito - cantidad,
          cantidad_camioneta: cantidadCamioneta + cantidad,
        });
      }

      return stockCamioneta;
    });

    res.json({
      mensaje: "Productos cargados en la camioneta correctamente.",
      productos: resultado,
    });
  } catch (error) {
    console.error("Error al cargar stock en la camioneta:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      error:
        error.original?.sqlMessage ||
        error.parent?.sqlMessage ||
        error.message ||
        "No se pudo cargar el stock en la camioneta.",
    });
  }
};

/**
 * @swagger
 * /api/inventario/devolver-deposito:
 *   post:
 *     summary: Devolver materiales de la camioneta al depósito central
 *     tags: [Inventario]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [id_producto, cantidad]
 *             properties:
 *               id_producto:
 *                 type: integer
 *               cantidad:
 *                 type: integer
 *     responses:
 *       200:
 *         description: Stock devuelto al depósito
 *       400:
 *         description: Cantidad inválida o no disponible en la camioneta
 *       403:
 *         description: Acceso exclusivo para técnicos
 *     security:
 *       - bearerAuth: []
 */
export const devolverStockDeposito = async (req, res) => {
  const idTecnico = Number(req.usuario.id);
  const idProducto = Number(req.body?.id_producto);
  const cantidad = Number(req.body?.cantidad);

  if (
    !Number.isInteger(idProducto) ||
    idProducto <= 0 ||
    !Number.isInteger(cantidad) ||
    cantidad <= 0
  ) {
    return res.status(400).json({
      error: "Se requiere un id_producto válido y una cantidad entera mayor a cero.",
    });
  }

  try {
    const resultado = await db.transaction(async (t) => {
      const producto = await Inventario.findByPk(idProducto, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!producto) {
        const error = new Error(`No existe el producto ${idProducto} en el depósito.`);
        error.statusCode = 404;
        throw error;
      }

      const stockTecnico = await StockTecnico.findOne({
        where: { id_tecnico: idTecnico, id_producto: idProducto },
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      const cantidadCamioneta = Number(stockTecnico?.cantidad || 0);
      if (!stockTecnico || cantidadCamioneta < cantidad) {
        const error = new Error(
          `Stock insuficiente en la camioneta para el producto ${idProducto}. Disponible: ${cantidadCamioneta}, solicitado: ${cantidad}.`,
        );
        error.statusCode = 400;
        throw error;
      }

      const stockDeposito = Number(producto.stock_actual);
      await stockTecnico.update(
        { cantidad: cantidadCamioneta - cantidad },
        { transaction: t },
      );
      await producto.update(
        { stock_actual: stockDeposito + cantidad },
        { transaction: t },
      );

      return {
        id_producto: idProducto,
        cantidad_camioneta: cantidadCamioneta - cantidad,
        stock_deposito: stockDeposito + cantidad,
      };
    });

    res.json({
      mensaje: "Stock devuelto al depósito central correctamente.",
      producto: resultado,
    });
  } catch (error) {
    console.error("Error al devolver stock al depósito:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      error:
        error.original?.sqlMessage ||
        error.parent?.sqlMessage ||
        error.message ||
        "No se pudo devolver el stock al depósito central.",
    });
  }
};

// 2. CREAR (POST)

/**
 * @swagger
 * /api/inventario:
 *   post:
 *     summary: Crear nuevo producto en inventario
 *     tags: [Inventario]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - nombre
 *               - stock_actual
 *               - stock_minimo
 *               - unidad_medida
 *             properties:
 *               nombre:
 *                 type: string
 *                 example: "Router GPON ONT"
 *               descripcion:
 *                 type: string
 *                 example: "Router óptico para clientes residenciales"
 *               stock_actual:
 *                 type: integer
 *                 example: 50
 *               stock_minimo:
 *                 type: integer
 *                 example: 10
 *               unidad_medida:
 *                 type: string
 *                 example: "Unidades"
 *     responses:
 *       200:
 *         description: Producto creado correctamente
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: "Item creado correctamente"
 *                 id_producto:
 *                   type: integer
 *                   example: 5
 *       500:
 *         description: Error interno al crear producto
 *     security:
 *       - bearerAuth: []
 */
export const crearItem = async (req, res) => {
  const { nombre, descripcion, stock_actual, stock_minimo, unidad_medida } =
    req.body;

  try {
    const [result] = await db.query(
      "INSERT INTO inventario (nombre, descripcion, stock_actual, stock_minimo, unidad_medida, activo, created_at) VALUES (?, ?, ?, ?, ?, 1, NOW())",

      {
        replacements: [
          nombre,
          descripcion || "",
          stock_actual,
          stock_minimo,
          unidad_medida || "Unidades",
        ],
        type: QueryTypes.INSERT,
      },
    );

    res.json({
      message: "Producto creado correctamente",
      id_producto: result,
    });
  } catch (error) {
    console.error("❌ ERROR EN EL BACKEND:", error.message);
    res.status(500).json({ error: error.message });
  }
};
// 3. ACTUALIZAR (PUT)

/**
 * @swagger
 * /api/inventario/{id}:
 *   put:
 *     summary: Actualizar producto del inventario por ID
 *     tags: [Inventario]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *           example: 1
 *         description: ID del producto a actualizar
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               nombre:
 *                 type: string
 *                 example: "Cable fibra óptica 200m"
 *               descripcion:
 *                 type: string
 *                 example: "Cable monomodo actualizado"
 *               stock_actual:
 *                 type: integer
 *                 example: 30
 *               stock_minimo:
 *                type: integer
 *                example: 10
 *               unidad_medida:
 *                 type: string
 *                 example: "metros"
 *     responses:
 *       200:
 *         description: Producto actualizado correctamente
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   productoActualizado:
 *       500:
 *         description: Error interno al actualizar producto
 *     security:
 *       - bearerAuth: []
 */
export const actualizarItem = async (req, res) => {
  const id = Number(req.params.id);

  const { nombre, descripcion, stock_actual, stock_minimo, unidad_medida } =
    req.body;

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "El ID del producto no es válido." });
  }
  if (
    typeof nombre !== "string" ||
    !nombre.trim() ||
    stock_actual === undefined ||
    stock_actual === null ||
    String(stock_actual).trim() === "" ||
    !Number.isInteger(Number(stock_actual)) ||
    Number(stock_actual) < 0 ||
    stock_minimo === undefined ||
    stock_minimo === null ||
    String(stock_minimo).trim() === "" ||
    !Number.isInteger(Number(stock_minimo)) ||
    Number(stock_minimo) < 0 ||
    typeof unidad_medida !== "string" ||
    !unidad_medida.trim()
  ) {
    return res.status(400).json({
      error: "Completa nombre y unidad, y usa valores enteros no negativos para el stock.",
    });
  }

  try {
    const producto = await db.transaction(async (t) => {
      const [existente] = await db.query(
        "SELECT id_producto FROM inventario WHERE id_producto = ? AND activo = 1 FOR UPDATE",
        {
          replacements: [id],
          type: QueryTypes.SELECT,
          transaction: t,
        },
      );

      if (!existente) {
        const error = new Error("No se encontró un producto activo con ese ID.");
        error.statusCode = 404;
        throw error;
      }

      await db.query(
        "UPDATE inventario SET nombre = ?, descripcion = ?, stock_actual = ?, stock_minimo = ?, unidad_medida = ? WHERE id_producto = ?",
        {
          replacements: [
            nombre,
            descripcion,
            stock_actual,
            stock_minimo,
            unidad_medida,
            id,
          ],
          type: QueryTypes.UPDATE,
          transaction: t,
        },
      );

      const [productoActualizado] = await db.query(
        "SELECT nombre, stock_actual, stock_minimo, unidad_medida FROM inventario WHERE id_producto = ?",
        {
          replacements: [id],
          type: QueryTypes.SELECT,
          transaction: t,
        },
      );

      if (!productoActualizado) {
        const error = new Error("No se encontró el producto para actualizar.");
        error.statusCode = 404;
        throw error;
      }

      return productoActualizado;
    });

    res.json({
      message: "Inventario actualizado correctamente",
      productoActualizado: producto,
    });
  } catch (error) {
    console.error(error);
    res.status(error.statusCode || 500).json({ error: error.message });
  }
};

/**
 * @swagger
 * /api/inventario/{id}/stock:
 *   post:
 *     summary: Sumar unidades al stock actual de un producto
 *     tags: [Inventario]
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
 *             required: [cantidad]
 *             properties:
 *               cantidad:
 *                 type: integer
 *                 minimum: 1
 *     responses:
 *       200:
 *         description: Stock sumado correctamente
 *       400:
 *         description: Cantidad inválida
 *       404:
 *         description: Producto no encontrado
 *     security:
 *       - bearerAuth: []
 */
export const agregarStock = async (req, res) => {
  const idProducto = Number(req.params.id);
  const cantidad = Number(req.body?.cantidad);

  if (
    !Number.isInteger(idProducto) ||
    idProducto <= 0 ||
    !Number.isInteger(cantidad) ||
    cantidad <= 0
  ) {
    return res.status(400).json({
      error: "El producto y la cantidad deben ser válidos; la cantidad debe ser un entero mayor a cero.",
    });
  }

  try {
    const producto = await db.transaction(async (t) => {
      const [existente] = await db.query(
        "SELECT id_producto FROM inventario WHERE id_producto = ? AND activo = 1 FOR UPDATE",
        {
          replacements: [idProducto],
          type: QueryTypes.SELECT,
          transaction: t,
        },
      );

      if (!existente) {
        const error = new Error("No se encontró un producto activo con ese ID.");
        error.statusCode = 404;
        throw error;
      }

      await db.query(
        "UPDATE inventario SET stock_actual = stock_actual + ? WHERE id_producto = ?",
        {
          replacements: [cantidad, idProducto],
          type: QueryTypes.UPDATE,
          transaction: t,
        },
      );

      const [productoActualizado] = await db.query(
        "SELECT nombre, stock_actual, stock_minimo, unidad_medida FROM inventario WHERE id_producto = ?",
        {
          replacements: [idProducto],
          type: QueryTypes.SELECT,
          transaction: t,
        },
      );

      return productoActualizado;
    });

    res.json({
      message: "Stock ingresado correctamente.",
      productoActualizado: producto,
    });
  } catch (error) {
    console.error("Error al ingresar stock:", error);
    res.status(error.statusCode || 500).json({ error: error.message });
  }
};

// 4. ELIMINAR (DELETE)

/**
 * @swagger
 * /api/inventario/{id}:
 *   delete:
 *     summary: Desactivar producto del inventario por ID (soft delete)
 *     tags: [Inventario]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *           example: 1
 *         description: ID del producto a desactivar
 *     responses:
 *       200:
 *         description: Producto desactivado correctamente
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: "Item eliminado"
 *       500:
 *         description: Error interno al eliminar producto
 *     security:
 *       - bearerAuth: []
 */
export const eliminarItem = async (req, res) => {
  const { id } = req.params;

  try {
    await db.query("UPDATE inventario SET activo = 0 WHERE id_producto = ?", {
      replacements: [id],
      type: QueryTypes.UPDATE,
    });
    res.json({ message: "Item eliminado" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
};

// ALERTAS PENDIENTES
export const getAlertasStock = async (req, res) => {
  try {
    const results = await db.query(
      "SELECT * FROM alertas_stock WHERE estado = 'pendiente' ORDER BY id_alerta DESC",

      { type: QueryTypes.SELECT },
    );
    res.json(results);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
};

// RESOLVER ALERTA
export const resolverAlerta = async (req, res) => {
  try {
    await db.query(
      "UPDATE alertas_stock SET estado = 'resuelta' WHERE id_alerta = ?",

      {
        replacements: [req.params.id],
        type: QueryTypes.UPDATE,
      },
    );
    res.json({ message: "Alerta resuelta" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
};
