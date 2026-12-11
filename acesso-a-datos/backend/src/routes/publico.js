// rutas de la web
const express = require("express");
const { consulta, comoUsuario } = require("../db");
const { registrar } = require("../actividad");
const { traducirError, errorPublico } = require("../errores");
const cfg = require("../config");

const router = express.Router();

const PARTES = ["cuerpo", "franja", "puntera", "talon", "suela", "cordones"];
const COLORES = ["Negro", "Blanco", "Azul eléctrico", "Rojo", "Verde", "Amarillo", "Naranja", "Gris"];
const TALLAS = [38, 39, 40, 41, 42, 43, 44, 45, 46];
const TIPOS_CLIENTE = ["particular", "club", "equipo"];

let idWeb = null;
async function usuarioWeb() {
  if (idWeb) return idWeb;
  const r = await consulta("SELECT id_usuario FROM usuarios WHERE username = $1 AND activo", [cfg.webUsuario]);
  if (!r.rows.length) throw errorPublico(`El usuario WEB_USUARIO (${cfg.webUsuario}) no existe o está desactivado.`, 500);
  idWeb = r.rows[0].id_usuario;
  return idWeb;
}

// catalogo para la web
router.get("/modelos", async (req, res) => {
  try {
    const r = await consulta(
      `SELECT m.codigo, m.nombre, m.categoria, m.precio_base::float AS precio_base,
              coalesce(sum(s.stock_disponible), 0)::int AS stock_total
         FROM modelos m LEFT JOIN stock s USING (id_modelo)
        GROUP BY m.id_modelo ORDER BY m.id_modelo`);
    res.json({ modelos: r.rows, tallas: TALLAS, extras: { personalizacion: 15, texto: 5 } });
  } catch (err) {
    const t = traducirError(err);
    res.status(t.http).json({ error: t.mensaje });
  }
});

router.get("/modelos/:codigo/stock", async (req, res) => {
  try {
    const r = await consulta(
      `SELECT s.talla::int, s.stock_disponible::int
         FROM stock s JOIN modelos m USING (id_modelo)
        WHERE m.codigo = $1 ORDER BY s.talla`, [req.params.codigo]);
    if (!r.rows.length) return res.status(404).json({ error: "Modelo no encontrado" });
    res.json({ codigo: req.params.codigo, stock: r.rows });
  } catch (err) {
    const t = traducirError(err);
    res.status(t.http).json({ error: t.mensaje });
  }
});

router.get("/colores", async (req, res) => {
  try {
    const r = await consulta(
      `SELECT m.codigo AS modelo, c.codigo, c.nombre, c.color_cuerpo AS cuerpo, c.color_franja AS franja,
              c.color_puntera AS puntera, c.color_talon AS talon, c.color_suela AS suela,
              c.color_cordones AS cordones, c.color_detalle AS acento
         FROM colores_catalogo c JOIN modelos m USING (id_modelo)
        WHERE c.activo
        ORDER BY m.id_modelo, c.orden`);
    const colores = {};
    for (const fila of r.rows) {
      const modelo = fila.modelo;
      delete fila.modelo;
      if (!colores[modelo]) {
        colores[modelo] = [];
      }
      colores[modelo].push(fila);
    }
    res.json({ colores });
  } catch (err) {
    if (err.code === "42P01") return res.json({ colores: {} });
    const t = traducirError(err);
    res.status(t.http).json({ error: t.mensaje });
  }
});

router.get("/catalogo/opciones", (req, res) => {
  res.json({
    tallas: TALLAS,
    partes: [
      { clave: "cuerpo", etiqueta: "Cuerpo" },
      { clave: "franja", etiqueta: "Franja" },
      { clave: "puntera", etiqueta: "Puntera" },
      { clave: "talon", etiqueta: "Talón" },
      { clave: "suela", etiqueta: "Suela" },
      { clave: "cordones", etiqueta: "Cordones" },
    ],
    colores: COLORES,
    extras: { personalizacion: 15, texto: 5 },
  });
});

router.post("/presupuesto", async (req, res) => {
  try {
    const b = req.body || {};
    const modelo = String(b.modelo || "").trim();
    const cantidad = Number(b.cantidad);
    const custom = b.custom !== false;
    const texto = String(b.texto_suela || b.texto || "").trim().toUpperCase();
    if (!modelo) throw errorPublico("Elige un modelo.");
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 500) throw errorPublico("La cantidad debe estar entre 1 y 500 pares.");
    if (texto.length > 12) throw errorPublico("El texto de la suela admite 12 caracteres.");
    const r = await consulta("SELECT precio_base::float AS precio_base FROM modelos WHERE codigo = $1", [modelo]);
    if (!r.rows.length) throw errorPublico("El modelo elegido no existe en el catálogo.");
    const precioUnitario = r.rows[0].precio_base + (custom ? 15 : 0) + (texto ? 5 : 0);
    res.json({
      modelo,
      cantidad,
      personalizado: custom,
      precio_unitario: precioUnitario,
      total: Math.round(precioUnitario * cantidad * 100) / 100,
    });
  } catch (err) {
    const t = traducirError(err);
    res.status(t.http).json({ error: t.mensaje });
  }
});

// comprobar los datos del formulario
function validarSolicitud(b) {
  const errores = [];
  const nombre = String(b.nombre || "").trim();
  const email = String(b.email || "").trim();
  if (nombre.length < 2) errores.push("El nombre es obligatorio.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errores.push("El correo electrónico no es válido.");
  const tipo = TIPOS_CLIENTE.includes(b.tipo_cliente) ? b.tipo_cliente : "particular";
  const modelo = String(b.modelo || "").trim();
  if (!modelo) errores.push("Elige un modelo.");

  let tallas = Array.isArray(b.tallas) ? b.tallas : [];
  tallas = tallas.map((t) => ({ talla: Number(t.talla), cantidad: Number(t.cantidad) }));
  for (const t of tallas) {
    if (!Number.isInteger(t.cantidad) || t.cantidad < 0) errores.push(`Cantidad no válida en talla ${t.talla}.`);
  }
  tallas = tallas.filter((t) => t.cantidad > 0);
  if (!tallas.length) errores.push("Indica al menos una talla con cantidad.");
  const vistas = [];
  for (const t of tallas) {
    if (!(Number.isInteger(t.talla) && t.talla >= 38 && t.talla <= 46)) errores.push(`Talla ${t.talla} fuera de rango (38-46).`);
    if (t.cantidad > 500) errores.push(`Cantidad demasiado alta en talla ${t.talla}.`);
    if (vistas.includes(t.talla)) errores.push(`Talla ${t.talla} repetida.`);
    vistas.push(t.talla);
  }

  let colores = null;
  if (b.colores && typeof b.colores === "object") {
    colores = {};
    for (const p of PARTES) {
      if (!COLORES.includes(b.colores[p])) { errores.push(`Color no válido en ${p}.`); break; }
      colores[p] = b.colores[p];
    }
  }
  const texto = String(b.texto_suela || "").trim().toUpperCase();
  if (texto.length > 12) errores.push("El texto de la suela admite 12 caracteres.");
  if (texto && !colores) errores.push("El texto en la suela solo está disponible en diseños personalizados.");
  const colorCatalogo = colores ? null : String(b.color_catalogo || "").trim() || null;

  if (errores.length) throw errorPublico(errores.join(" "));
  return { nombre, email, telefono: String(b.telefono || "").trim(), tipo, modelo, tallas, colores, colorCatalogo, texto: texto || null };
}

// pedido desde la web
router.post("/solicitudes", async (req, res) => {
  let datos;
  try {
    datos = validarSolicitud(req.body || {});
    const id = await usuarioWeb();
    const pedido = await comoUsuario(id, async (db) => {
      const m = await db.query("SELECT id_modelo, precio_base::float AS precio_base FROM modelos WHERE codigo = $1", [datos.modelo]);
      if (!m.rows.length) throw errorPublico("El modelo elegido no existe en el catálogo.");
      const idModelo = m.rows[0].id_modelo;
      const precioBase = m.rows[0].precio_base;

      const buscado = await db.query("SELECT id_cliente FROM clientes WHERE email = $1", [datos.email]);
      const idCliente = buscado.rows.length
        ? buscado.rows[0].id_cliente
        : (await db.query(
            "INSERT INTO clientes (nombre, email, telefono, tipo) VALUES ($1,$2,$3,$4) RETURNING id_cliente",
            [datos.nombre, datos.email, datos.telefono || null, datos.tipo])).rows[0].id_cliente;

      let colores = datos.colores;
      if (!colores && datos.colorCatalogo) {
        const col = await db.query(
          `SELECT color_cuerpo AS cuerpo, color_franja AS franja, color_puntera AS puntera,
                  color_talon AS talon, color_suela AS suela, color_cordones AS cordones
             FROM colores_catalogo WHERE codigo = $1 AND id_modelo = $2 AND activo`,
          [datos.colorCatalogo, idModelo]);
        if (!col.rows.length) throw errorPublico("Ese color no existe para el modelo elegido.");
        colores = col.rows[0];
      }
      let idPersonalizacion = null;
      if (colores) {
        const per = await db.query(
          `INSERT INTO personalizaciones (color_cuerpo, color_franja, color_puntera,
                  color_talon, color_suela, color_cordones, texto_suela)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id_personalizacion`,
          [colores.cuerpo, colores.franja, colores.puntera, colores.talon, colores.suela, colores.cordones, datos.texto]);
        idPersonalizacion = per.rows[0].id_personalizacion;
      }

      const esPersonalizado = Boolean(datos.colores);
      const precio = precioBase + (esPersonalizado ? 15 : 0) + (datos.texto ? 5 : 0);
      const p = await db.query(
        "INSERT INTO pedidos (id_cliente, tipo, creado_por) VALUES ($1,$2,$3) RETURNING id_pedido, referencia",
        [idCliente, esPersonalizado ? "custom" : "estandar", id]);
      for (const t of datos.tallas) {
        await db.query(
          `INSERT INTO lineas_pedido (id_pedido, id_modelo, talla, cantidad, precio_unitario, id_personalizacion)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [p.rows[0].id_pedido, idModelo, t.talla, t.cantidad, precio, idPersonalizacion]);
      }
      const tot = await db.query("SELECT referencia, total::float, tipo, estado FROM pedidos WHERE id_pedido = $1", [p.rows[0].id_pedido]);
      return tot.rows[0];
    });
    let pares = 0;
    for (const t of datos.tallas) {
      pares += t.cantidad;
    }
    registrar({ usuario: cfg.webUsuario, rol: "Web", accion: "solicitud_web", resultado: "correcto", detalle: `pedido=${pedido.referencia} pares=${pares}` });
    pedido.ok = true;
    pedido.pares = pares;
    res.status(201).json(pedido);
  } catch (err) {
    const t = traducirError(err);
    registrar({ usuario: cfg.webUsuario, rol: "Web", accion: "solicitud_web", resultado: t.resultado, detalle: "motivo=" + t.mensaje.slice(0, 120) });
    res.status(t.http).json({ error: t.mensaje });
  }
});

module.exports = router;
