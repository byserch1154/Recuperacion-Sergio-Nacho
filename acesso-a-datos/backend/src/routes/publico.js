/* =============================================================
   API PÚBLICA (la usa la web corporativa, sin login)
     GET  /api/modelos                 catálogo con precio y tallas
     GET  /api/modelos/:codigo/stock   disponibilidad por talla
     GET  /api/colores                 colores de catálogo de cada modelo
     GET  /api/catalogo/opciones       tallas, partes y paleta del configurador
     POST /api/presupuesto             precio orientativo de un diseño
     POST /api/solicitudes             solicitud (Custom o color de catálogo) -> pedido 'pendiente'
   -------------------------------------------------------------
   Recorrido de una solicitud desde la web:
   1. La página llama a /api/modelos y /api/colores para pintar el catálogo.
   2. El cliente elige modelo, tallas y colores en el formulario.
   3. Al enviar, la página hace POST /api/solicitudes con todo.
   4. Aquí se valida otra vez, se crea cliente + pedido + líneas en una sola
      transacción firmada por el usuario configurado en WEB_USUARIO, y el
      pedido queda en estado 'pendiente'.
   5. Ese pedido aparece en el panel, y al confirmarlo pasa a Odoo.
   Los tres GET no necesitan identidad: son de solo lectura.
============================================================= */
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

// Las altas de la web las firma un usuario real de la base, el que se indique
// en WEB_USUARIO (.env). Tiene que ser Comercial o Administrador, porque los
// triggers le exigen el permiso 'crear_pedido'. Se guarda en memoria para no
// consultarlo en cada solicitud.
let idWeb = null; // id del usuario que firma las altas de la web
async function usuarioWeb() {
  if (idWeb) return idWeb;
  const r = await consulta("SELECT id_usuario FROM usuarios WHERE username = $1 AND activo", [cfg.webUsuario]);
  if (!r.rows.length) throw errorPublico(`El usuario WEB_USUARIO (${cfg.webUsuario}) no existe o está desactivado.`, 500);
  idWeb = r.rows[0].id_usuario;
  return idWeb;
}

// Catálogo para la web: modelos con precio y stock total, más las tallas y
// los recargos, que son datos de presentación. El precio real de cada línea
// se calcula al crear el pedido.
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

// Stock por talla de un modelo concreto: lo usa la ficha de producto para
// desactivar tallas agotadas. Si el código no existe, 404.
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

// Colores de catálogo agrupados por modelo, para el desplegable de la ficha.
// Son 18 filas cargadas aparte (no vienen en los scripts de base-de-datos).
// Si la tabla no existe o está vacía se devuelve vacío en vez de romper la web.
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
    r.rows.forEach(({ modelo, ...c }) => (colores[modelo] = colores[modelo] || []).push(c));
    res.json({ colores });
  } catch (err) {
    if (err.code === "42P01") return res.json({ colores: {} });
    const t = traducirError(err);
    res.status(t.http).json({ error: t.mensaje });
  }
});

/* Opciones del configurador (personaliza.html) y del formulario de contacto:
   tallas, partes personalizables y paleta de colores. Son datos fijos de
   presentación, así que no hace falta consultar la base. */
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

/* Presupuesto orientativo del configurador. Usa la misma regla que el alta
   del pedido: precio base del modelo + 15 € si el diseño es personalizado
   + 5 € si lleva texto en la suela. No guarda nada: el precio real de cada
   línea se vuelve a calcular al crear el pedido. */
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

/* Validación en el servidor (la del navegador se puede saltar).
   Las reglas definitivas (tallas 38-46, colores, cantidad > 0...) están
   además en PostgreSQL como DOMAIN y CHECK. */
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
  // Las cantidades tienen que ser números enteros y no negativos (nada de 2,5 pares)
  for (const t of tallas) {
    if (!Number.isInteger(t.cantidad) || t.cantidad < 0) errores.push(`Cantidad no válida en talla ${t.talla}.`);
  }
  tallas = tallas.filter((t) => t.cantidad > 0);
  if (!tallas.length) errores.push("Indica al menos una talla con cantidad.");
  const vistas = new Set();
  for (const t of tallas) {
    if (!(Number.isInteger(t.talla) && t.talla >= 38 && t.talla <= 46)) errores.push(`Talla ${t.talla} fuera de rango (38-46).`);
    if (t.cantidad > 500) errores.push(`Cantidad demasiado alta en talla ${t.talla}.`);
    if (vistas.has(t.talla)) errores.push(`Talla ${t.talla} repetida.`);
    vistas.add(t.talla);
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
  // Color de catálogo (solo si no es personalizado). Que exista y sea del modelo lo comprueba la BD.
  const colorCatalogo = colores ? null : String(b.color_catalogo || "").trim() || null;

  if (errores.length) throw errorPublico(errores.join(" "));
  return { nombre, email, telefono: String(b.telefono || "").trim(), tipo, modelo, tallas, colores, colorCatalogo, texto: texto || null };
}

/* Alta de una solicitud desde la web. Todo va en UNA transacción de la base:
   1. validarSolicitud() comprueba los datos antes de tocar nada.
   2. Se comprueba que el modelo existe.
   3. El cliente se busca por email (es UNIQUE) y, si no está, se crea.
   4. Los colores van a personalizaciones y la cabecera guarda su tipo.
   5. Se inserta una línea por talla con el precio ya calculado, y el total lo
      recalcula el trigger de la base a partir de esas líneas.
   6. Al final se apunta en el TXT de actividad, también si ha fallado.
   Si algo falla, el ROLLBACK de comoUsuario() no deja ni cliente ni pedido. */
router.post("/solicitudes", async (req, res) => {
  let datos;
  try {
    datos = validarSolicitud(req.body || {});
    const id = await usuarioWeb();
    // UNA transacción: cliente + pedido + líneas. Si una línea falla no queda nada.
    const pedido = await comoUsuario(id, async (db) => {
      const m = await db.query("SELECT id_modelo, precio_base::float AS precio_base FROM modelos WHERE codigo = $1", [datos.modelo]);
      if (!m.rows.length) throw errorPublico("El modelo elegido no existe en el catálogo.");
      const idModelo = m.rows[0].id_modelo;
      const precioBase = m.rows[0].precio_base;

      // Cliente por email: su email es UNIQUE, así que se busca antes de crear
      const buscado = await db.query("SELECT id_cliente FROM clientes WHERE email = $1", [datos.email]);
      const idCliente = buscado.rows.length
        ? buscado.rows[0].id_cliente
        : (await db.query(
            "INSERT INTO clientes (nombre, email, telefono, tipo) VALUES ($1,$2,$3,$4) RETURNING id_cliente",
            [datos.nombre, datos.email, datos.telefono || null, datos.tipo])).rows[0].id_cliente;

      // Colores en personalizaciones. Sirve para los elegidos a mano y para un
      // color de catálogo (se copian los suyos), porque la línea solo guarda
      // el id de la personalización.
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

      // El precio se calcula aquí: este esquema no tiene trigger de precio.
      // Base + 15 si el diseño es personalizado + 5 por texto en la suela.
      // Un color de catálogo NO es personalización: no lleva recargo.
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
      // El total lo recalcula el trigger de la base al insertar las líneas
      const tot = await db.query("SELECT referencia, total::float, tipo, estado FROM pedidos WHERE id_pedido = $1", [p.rows[0].id_pedido]);
      return tot.rows[0];
    });
    const pares = datos.tallas.reduce((s, t) => s + t.cantidad, 0);
    registrar({ usuario: cfg.webUsuario, rol: "Web", accion: "solicitud_web", resultado: "correcto", detalle: `pedido=${pedido.referencia} pares=${pares}` });
    res.status(201).json({ ok: true, ...pedido, pares });
  } catch (err) {
    const t = traducirError(err);
    registrar({ usuario: cfg.webUsuario, rol: "Web", accion: "solicitud_web", resultado: t.resultado, detalle: "motivo=" + t.mensaje.slice(0, 120) });
    res.status(t.http).json({ error: t.mensaje });
  }
});

module.exports = router;
