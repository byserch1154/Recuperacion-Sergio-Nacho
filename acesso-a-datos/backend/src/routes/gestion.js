/* =============================================================
   API DE GESTIÓN (panel interno, requiere login)
   Todas las operaciones se ejecutan con comoUsuario(): la BD conoce al
   usuario autenticado, comprueba su permiso y lo apunta en log_eventos.
   -------------------------------------------------------------
   El orden de las rutas de este fichero importa: /login se declara ANTES
   de router.use(auth.requiereSesion), porque si no pediría token para
   entrar. A partir de esa línea, todo lo demás exige sesión.

   Recorrido del panel de punta a punta:
   1. POST /login comprueba credenciales en PostgreSQL y devuelve un token.
   2. Cada llamada siguiente lleva ese token en Authorization: Bearer.
   3. Las consultas son SQL sobre las tablas del esquema (clientes, pedidos,
      lineas_pedido, personalizaciones, log_eventos...).
   4. Los cambios (estado, alta de pedido, usuarios) van dentro de una
      transacción; si algo falla no queda nada a medias.
   5. Al confirmar un pedido se intenta crear en Odoo sin bloquear el
      resultado local: si Odoo falla, el pedido sigue confirmado en SPEAKE.
============================================================= */
const express = require("express");
const { comoUsuario, consulta } = require("../db");
const auth = require("../auth");
const { registrar, describirFiltros } = require("../actividad");
const { traducirError, errorPublico } = require("../errores");
const { aCsv, exportarContrato, exportarUsuariosJson } = require("../exportaciones");
const odoo = require("../odoo");

const router = express.Router();

/* Ejecuta una operación, registra el resultado en el TXT y responde.
   Es la pieza que usan casi todas las rutas del panel, así que conviene
   tenerla clara:
   1. Coge el usuario de la sesión, ya validada por requiereSesion.
   2. Llama a comoUsuario(), que abre una transacción en PostgreSQL y
      propaga la identidad: la base comprueba permisos y escribe auditoría.
   3. Si sale bien, apunta el resultado en actividad_sneaker.txt.
   4. Si sale mal, traduce el error, lo apunta también y responde.
   El TXT se escribe DESPUÉS de COMMIT/ROLLBACK, así nunca marca como
   "correcto" algo que la base de datos ha deshecho.
   fn es la función que hace el trabajo real: consultar, insertar, exportar. */
async function operar(req, res, accion, fn, { detalle, instantanea } = {}) {
  const s = req.sesion;
  try {
    const salida = await comoUsuario(s.id, fn, { instantanea });
    const info = typeof detalle === "function" ? detalle(salida) : (detalle || "");
    const vacio = salida && Array.isArray(salida.filas) && salida.filas.length === 0;
    registrar({ usuario: s.usuario, rol: s.rol, accion, resultado: vacio ? "vacio" : "correcto", detalle: info });
    return salida;
  } catch (err) {
    const t = traducirError(err);
    const info = typeof detalle === "function" ? "" : (detalle || "");
    registrar({ usuario: s.usuario, rol: s.rol, accion, resultado: t.resultado, detalle: (info ? info + " " : "") + "motivo=" + t.mensaje.slice(0, 140) });
    res.status(t.http).json({ error: t.mensaje });
    return undefined;
  }
}

// ---------------------------------------------------------------- sesión
// Login: no lleva token (todavía no hay). Devuelve token, usuario, rol y los
// permisos del rol para que el panel sepa qué botones enseñar.
router.post("/login", async (req, res) => {
  const { usuario, password } = req.body || {};
  try {
    const s = await auth.login(String(usuario || ""), String(password || ""));
    if (!s) {
      registrar({ usuario: String(usuario || "").slice(0, 40), accion: "login", resultado: "rechazado", detalle: "credenciales no válidas o usuario inactivo" });
      return res.status(401).json({ error: "Usuario o contraseña incorrectos." });
    }
    registrar({ usuario: s.usuario, rol: s.rol, accion: "login", resultado: "correcto" });
    res.json({ token: s.token, usuario: s.usuario, rol: s.rol, permisos: await auth.permisosDe(s.id) });
  } catch (err) {
    const t = traducirError(err);
    registrar({ usuario: String(usuario || "").slice(0, 40), accion: "login", resultado: "error", detalle: t.mensaje });
    res.status(t.http).json({ error: t.mensaje });
  }
});

// A partir de esta línea, las rutas del panel exigen token válido.
// Se limitan a los prefijos que existen de verdad, para que una ruta /api/
// inexistente caiga en el 404 de server.js y no en un 401 engañoso.
// Si falta el token o ha caducado, responde 401 y el panel vuelve al login.
const RUTAS_PRIVADAS = ["/logout", "/me", "/pedidos", "/odoo", "/clientes",
  "/indicadores", "/stock-bajo", "/auditoria", "/usuarios", "/exportar-contrato"];
router.use(RUTAS_PRIVADAS, auth.requiereSesion);

// Logout: borra el token de la memoria del servidor
router.post("/logout", (req, res) => {
  registrar({ usuario: req.sesion.usuario, rol: req.sesion.rol, accion: "logout", resultado: "correcto" });
  auth.logout(req.token);
  res.json({ ok: true });
});

// /me sirve para reanudar la sesión al recargar la página: el panel manda el
// token guardado y recibe de nuevo usuario, rol y permisos.
router.get("/me", async (req, res) => {
  res.json({ usuario: req.sesion.usuario, rol: req.sesion.rol, permisos: await auth.permisosDe(req.sesion.id) });
});

// --------------------------------------------------------------- pedidos
const ESTADOS = ["pendiente", "confirmado", "entregado", "cancelado"];
const esFecha = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);

/* Normaliza los filtros que llegan por la URL. Cada campo vacío se convierte
   en null, que para la función de la base significa "sin restricción".
   Además se comprueba que las fechas tengan forma AAAA-MM-DD y que el
   rango no esté al revés. */
function leerFiltros(q) {
  const f = {
    cliente: (q.cliente || "").trim() || null,
    modelo: (q.modelo || "").trim() || null,
    estado: ESTADOS.includes(q.estado) ? q.estado : null,
    desde: esFecha(q.desde || "") ? q.desde : null,
    hasta: esFecha(q.hasta || "") ? q.hasta : null,
  };
  if (f.desde && f.hasta && f.desde > f.hasta) throw errorPublico("La fecha «desde» es posterior a «hasta».");
  return f;
}

// La búsqueda se hace con una sola consulta SQL: los filtros vacíos llegan
// como NULL y el WHERE los ignora, así que la lógica no se duplica en Node.
const SQL_BUSCAR = `
  SELECT p.referencia, p.fecha, c.nombre AS cliente, p.estado, p.tipo,
         COALESCE(sum(l.cantidad), 0)::int AS pares,
         p.total::float AS total
    FROM pedidos p
    JOIN clientes c USING (id_cliente)
    LEFT JOIN lineas_pedido l USING (id_pedido)
   WHERE ($1::text IS NULL OR c.nombre ILIKE '%' || $1 || '%')
     AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM lineas_pedido l2
                                        JOIN modelos m2 USING (id_modelo)
                                       WHERE l2.id_pedido = p.id_pedido AND m2.codigo = $2))
     AND ($3::text IS NULL OR p.estado = $3)
     AND ($4::date IS NULL OR p.fecha >= $4)
     AND ($5::date IS NULL OR p.fecha <= $5)
   GROUP BY p.id_pedido, c.nombre
   ORDER BY p.fecha DESC, p.referencia`;
const paramsBuscar = (f) => [f.cliente, f.modelo, f.estado, f.desde, f.hasta];

// Listado con filtros combinables. Después de leer los pedidos se le pega a
// cada fila su estado en Odoo, para que el panel pueda enseñarlo en la tabla.
router.get("/pedidos", async (req, res) => {
  let f;
  try { f = leerFiltros(req.query); } catch (e) { return res.status(400).json({ error: e.message }); }
  const accion = req.query.limpiar === "1" ? "limpiar_filtros" : "buscar_pedidos";
  const out = await operar(req, res, accion, async (db) => ({ filas: (await db.query(SQL_BUSCAR, paramsBuscar(f))).rows }),
    { detalle: (o) => `${describirFiltros(f)} filas=${o.filas.length}` });
  if (!out) return;
  const enOdoo = await estadosOdoo();
  out.filas.forEach((p) => { p.odoo = enOdoo[p.referencia] || null; });
  res.json({ filas: out.filas, filtros: f, consultado: new Date().toISOString() });
});

// Estado de sincronización con Odoo de cada pedido (vacío mientras no haya
// ningún envío apuntado en pedidos_odoo)
async function estadosOdoo() {
  try {
    const r = await consulta(
      `SELECT p.referencia, o.pedido_odoo, o.estado, o.mensaje
         FROM pedidos_odoo o JOIN pedidos p USING (id_pedido)`);
    return Object.fromEntries(r.rows.map((x) => [x.referencia, x]));
  } catch (err) {
    return {};
  }
}

// Exportación CSV del resultado actual filtrado: mismas filas que la tabla y
// mismo token. Se añade BOM al principio para que Excel entienda el UTF-8.
router.get("/pedidos/export.csv", async (req, res) => {
  let f;
  try { f = leerFiltros(req.query); } catch (e) { return res.status(400).json({ error: e.message }); }
  const out = await operar(req, res, "exportar_csv_pedidos", async (db) => ({ filas: (await db.query(SQL_BUSCAR, paramsBuscar(f))).rows }),
    { detalle: (o) => `${describirFiltros(f)} filas=${o.filas.length}` });
  if (!out) return;
  const csv = aCsv(["referencia", "fecha", "cliente", "estado", "tipo", "pares", "total"], out.filas);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="pedidos_filtrados_${Date.now()}.csv"`);
  res.send("﻿" + csv); // BOM para que Excel reconozca UTF-8
});

// Detalle de un pedido: cabecera + líneas en una sola consulta.
// La respuesta se monta aquí en un objeto ordenado para el panel.
router.get("/pedidos/:ref", async (req, res) => {
  const ref = String(req.params.ref).toUpperCase();
  const out = await operar(req, res, "ver_pedido", async (db) => ({ filas: (await db.query(
    `SELECT p.referencia, p.fecha, c.nombre AS cliente, p.estado, p.tipo, p.total::float AS total,
            l.id_linea, m.nombre AS modelo, l.talla, l.cantidad,
            l.precio_unitario::float AS precio_unitario,
            concat_ws(' / ', pe.color_cuerpo, pe.color_franja, pe.color_puntera,
                      pe.color_talon, pe.color_suela, pe.color_cordones) AS personalizacion,
            pe.texto_suela
       FROM pedidos p
       JOIN clientes c USING (id_cliente)
       LEFT JOIN lineas_pedido l USING (id_pedido)
       LEFT JOIN modelos m ON m.id_modelo = l.id_modelo
       LEFT JOIN personalizaciones pe USING (id_personalizacion)
      WHERE p.referencia = $1
      ORDER BY l.id_linea`, [ref])).rows }),
    { detalle: (o) => `pedido=${ref} lineas=${o.filas.filter((x) => x.id_linea).length}` });
  if (!out) return;
  if (!out.filas.length) return res.status(404).json({ error: `No existe el pedido ${ref}.` });
  const c = out.filas[0];
  res.json({
    referencia: c.referencia, fecha: c.fecha, cliente: c.cliente, estado: c.estado, tipo: c.tipo, total: Number(c.total),
    odoo: (await estadosOdoo())[c.referencia] || null,
    lineas: out.filas.filter((x) => x.id_linea).map((l) => ({
      id_linea: l.id_linea, modelo: l.modelo, talla: l.talla, cantidad: l.cantidad,
      precio_unitario: Number(l.precio_unitario), personalizacion: l.personalizacion, texto_suela: l.texto_suela })),
  });
});

/* Alta desde el panel: cabecera + líneas en UNA transacción.
   Si una línea falla (modelo inexistente, cantidad no válida), el ROLLBACK
   de comoUsuario() deshace también la cabecera: no quedan pedidos vacíos.
   El total y el tipo los calcula la base con sus triggers, no este código. */
router.post("/pedidos", async (req, res) => {
  const b = req.body || {};
  const lineas = Array.isArray(b.lineas) ? b.lineas : [];
  const out = await operar(req, res, "crear_pedido", async (db) => {
    if (!lineas.length) throw errorPublico("Añade al menos una línea.");
    const idCliente = parseInt(b.id_cliente, 10);
    const cli = await db.query("SELECT id_cliente FROM clientes WHERE id_cliente = $1", [idCliente]);
    if (!cli.rows.length) throw errorPublico("Ese cliente no existe.");
    // El tipo depende de si hay personalización: la tabla no lo deduce sola.
    const custom = lineas.some((l) => l.colores && l.colores.cuerpo);
    const p = await db.query(
      "INSERT INTO pedidos (id_cliente, tipo, creado_por) VALUES ($1, $2, $3) RETURNING id_pedido, referencia",
      [idCliente, custom ? "custom" : "estandar", req.sesion.id]);
    for (const l of lineas) {
      const m = await db.query("SELECT id_modelo, precio_base::float AS precio_base FROM modelos WHERE codigo = $1", [l.modelo]);
      if (!m.rows.length) throw errorPublico(`Modelo «${l.modelo}» inexistente.`);
      if (!Number.isInteger(Number(l.cantidad)) || Number(l.cantidad) <= 0) throw errorPublico(`Cantidad no válida en la talla ${l.talla}.`);
      if (!Number.isInteger(Number(l.talla))) throw errorPublico(`Talla no válida: ${l.talla}.`);
      const c = l.colores || {};
      const texto = (l.texto_suela || "").trim().toUpperCase() || null;
      // Los colores van en su propia tabla y la línea solo guarda el id.
      let idPersonalizacion = null;
      if (c.cuerpo) {
        if (!c.franja || !c.puntera || !c.talon || !c.suela || !c.cordones) {
          throw errorPublico(`Faltan colores en la talla ${l.talla}.`);
        }
        const per = await db.query(
          `INSERT INTO personalizaciones (color_cuerpo, color_franja, color_puntera,
                  color_talon, color_suela, color_cordones, texto_suela)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id_personalizacion`,
          [c.cuerpo, c.franja, c.puntera, c.talon, c.suela, c.cordones, texto]);
        idPersonalizacion = per.rows[0].id_personalizacion;
      }
      // Precio: se calcula aquí porque este esquema no tiene trigger de precio.
      const precio = m.rows[0].precio_base + (idPersonalizacion ? 15 : 0) + (texto ? 5 : 0);
      await db.query(
        `INSERT INTO lineas_pedido (id_pedido, id_modelo, talla, cantidad, precio_unitario, id_personalizacion)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [p.rows[0].id_pedido, m.rows[0].id_modelo, Number(l.talla), Number(l.cantidad), precio, idPersonalizacion]);
    }
    return (await db.query("SELECT referencia, total::float, tipo, estado FROM pedidos WHERE id_pedido = $1", [p.rows[0].id_pedido])).rows[0];
  }, { detalle: (o) => `pedido=${o.referencia} lineas=${lineas.length}` });
  if (out) res.status(201).json(out);
});

// Confirmar / cancelar / entregar: el stock lo mueve el trigger t3_pedidos_stock
router.patch("/pedidos/:ref/estado", async (req, res) => {
  const ref = String(req.params.ref).toUpperCase();
  const estado = String((req.body || {}).estado || "");
  const out = await operar(req, res, "cambiar_estado", async (db) => {
    if (!ESTADOS.includes(estado)) throw errorPublico("Estado no válido.");
    const r = await db.query("UPDATE pedidos SET estado = $1 WHERE referencia = $2 RETURNING referencia, estado, total::float", [estado, ref]);
    if (!r.rows.length) throw errorPublico(`No existe el pedido ${ref}.`, 404);
    return r.rows[0];
  }, { detalle: `pedido=${ref} nuevo_estado=${estado}` });
  if (!out) return;
  // Un pedido confirmado pasa a Odoo. Si Odoo falla, la confirmación en SPEAKE
  // se mantiene y el error queda apuntado para reenviarlo desde el panel.
  // El estado en Odoo no se guarda aquí: lo apunta enviarAOdoo() con
  // la tabla pedidos_odoo, en una transacción aparte.
  if (estado === "confirmado" && odoo.activo()) out.odoo = await enviarAOdoo(req, ref);
  res.json(out);
});

// Reenvío manual a Odoo (por ejemplo si la máquina de Odoo estaba apagada)
router.post("/pedidos/:ref/odoo", async (req, res) => {
  if (!odoo.activo()) return res.status(400).json({ error: "La integración con Odoo no está configurada en .env." });
  const r = await enviarAOdoo(req, String(req.params.ref).toUpperCase());
  // 400 = no se puede enviar (permiso o estado); 502 = Odoo no respondió bien
  const http = r.estado === "enviado" ? 200 : r.rechazado ? 400 : 502;
  res.status(http).json(r.estado === "enviado" ? r : { ...r, error: r.mensaje });
});

// Estado de la integración con Odoo: lo usa el panel al entrar para avisar
// si está apagada, conectada o sin conexión.
router.get("/odoo/estado", async (req, res) => {
  res.json(await odoo.comprobar());
});

/* Envío de un pedido a Odoo, en tres pasos separados a propósito:
   1. La base prepara y valida los datos: comprobar_permiso() mira el permiso
      y el pedido tiene que estar confirmado. Si esto falla, no se toca Odoo.
   2. Se llama a Odoo. Si falla, no se pierde el pedido: se guarda el error.
   3. Se apunta en SPEAKE qué ha pasado (tabla pedidos_odoo) y en el TXT
      de actividad.
   Así una máquina de Odoo apagada no rompe el trabajo del panel. */
async function enviarAOdoo(req, ref) {
  const s = req.sesion;
  let resultado;
  let filas;
  try {
    // La BD comprueba el permiso y el pedido tiene que estar confirmado
    filas = await comoUsuario(s.id, async (db) => {
      await db.query("SELECT comprobar_permiso('confirmar_pedido')");
      const ex = await db.query("SELECT estado FROM pedidos WHERE referencia = $1", [ref]);
      if (!ex.rows.length) throw errorPublico(`No existe el pedido ${ref}.`);
      if (ex.rows[0].estado !== "confirmado") throw errorPublico("Solo se envían a Odoo los pedidos confirmados.");
      return (await db.query(
        `SELECT c.nombre AS cliente, c.email, c.telefono, c.tipo AS tipo_cliente,
                m.nombre AS modelo, l.talla, l.cantidad,
                l.precio_unitario::float AS precio_unitario,
                concat_ws(' / ', pe.color_cuerpo, pe.color_franja, pe.color_puntera,
                          pe.color_talon, pe.color_suela, pe.color_cordones) AS personalizacion,
                pe.texto_suela,
                (p.tipo = 'custom') AS personalizado,
                cc.nombre AS color_catalogo
           FROM pedidos p
           JOIN clientes c USING (id_cliente)
           JOIN lineas_pedido l USING (id_pedido)
           JOIN modelos m ON m.id_modelo = l.id_modelo
           LEFT JOIN personalizaciones pe USING (id_personalizacion)
           -- La línea no guarda el color de catálogo: se reconoce comparando
           -- sus 6 colores con los de colores_catalogo del mismo modelo.
           LEFT JOIN colores_catalogo cc
                  ON p.tipo <> 'custom' AND cc.id_modelo = l.id_modelo AND cc.activo
                 AND cc.color_cuerpo = pe.color_cuerpo AND cc.color_franja = pe.color_franja
                 AND cc.color_puntera = pe.color_puntera AND cc.color_talon = pe.color_talon
                 AND cc.color_suela = pe.color_suela AND cc.color_cordones = pe.color_cordones
          WHERE p.referencia = $1
          ORDER BY l.id_linea`, [ref])).rows;
    });
  } catch (err) {
    const t = traducirError(err).mensaje;
    registrar({ usuario: s.usuario, rol: s.rol, accion: "enviar_odoo", resultado: "rechazado", detalle: `pedido=${ref} ${t}`.slice(0, 200) });
    return { estado: "error", rechazado: true, pedido_odoo: null, id_odoo: null, mensaje: t };
  }
  try {
    const c = filas[0];
    const enviado = await odoo.enviarPedido({
      referencia: ref,
      cliente: { nombre: c.cliente, email: c.email, telefono: c.telefono, tipo: c.tipo_cliente },
      lineas: filas.map((l) => ({
        modelo: l.modelo, talla: l.talla, cantidad: l.cantidad, precio: Number(l.precio_unitario),
        // Un pedido estándar no es personalizado aunque tenga personalizaciones:
        // los colores son del catálogo, no elegidos por el cliente.
        personalizacion: l.personalizado ? l.personalizacion : null,
        texto: l.texto_suela, colorCatalogo: l.color_catalogo,
      })),
    });
    const nota = enviado.nuevo ? "creado en Odoo" : "ya existía en Odoo";
    resultado = { estado: "enviado", pedido_odoo: enviado.nombre, id_odoo: enviado.id, mensaje: nota };
  } catch (err) {
    resultado = { estado: "error", pedido_odoo: null, id_odoo: null, mensaje: err.message };
  }
  try {
    await comoUsuario(s.id, (db) => db.query(
      `INSERT INTO pedidos_odoo (id_pedido, pedido_odoo, id_odoo, estado, mensaje, actualizado)
       SELECT id_pedido, $2, $3, $4, $5, now() FROM pedidos WHERE referencia = $1
       ON CONFLICT (id_pedido) DO UPDATE
         SET pedido_odoo = EXCLUDED.pedido_odoo, id_odoo = EXCLUDED.id_odoo,
             estado = EXCLUDED.estado, mensaje = EXCLUDED.mensaje, actualizado = now()`,
      [ref, resultado.pedido_odoo, resultado.id_odoo, resultado.estado, resultado.mensaje]));
  } catch (err) {
    resultado.mensaje += " (no se pudo guardar en SPEAKE: " + traducirError(err).mensaje + ")";
  }
  registrar({ usuario: s.usuario, rol: s.rol, accion: "enviar_odoo", resultado: resultado.estado === "enviado" ? "correcto" : "error",
    detalle: `pedido=${ref} odoo=${resultado.pedido_odoo || "-"} ${resultado.mensaje}`.slice(0, 200) });
  return resultado;
}

// Lista de clientes para el desplegable de "nuevo pedido".
// comprobar_permiso se llama a mano porque esta consulta no pasa por una
// función de la base que ya lo compruebe.
router.get("/clientes", async (req, res) => {
  const out = await operar(req, res, "listar_clientes", async (db) => {
    await db.query("SELECT comprobar_permiso('consultar_pedidos')");
    return { filas: (await db.query("SELECT id_cliente, nombre, tipo FROM clientes ORDER BY nombre")).rows };
  }, { detalle: (o) => `filas=${o.filas.length}` });
  if (out) res.json(out);
});

// ------------------------------------------------------ indicadores y análisis
router.get("/indicadores", async (req, res) => {
  const out = await operar(req, res, "ver_indicadores", async (db) => {
    const ind = (await db.query(
      `SELECT 'pedidos_totales' AS indicador, count(*)::float AS valor FROM pedidos
        UNION ALL SELECT 'pedidos_pendiente', count(*)::float FROM pedidos WHERE estado = 'pendiente'
        UNION ALL SELECT 'pedidos_confirmado', count(*)::float FROM pedidos WHERE estado = 'confirmado'
        UNION ALL SELECT 'pedidos_entregado', count(*)::float FROM pedidos WHERE estado = 'entregado'
        UNION ALL SELECT 'pedidos_cancelado', count(*)::float FROM pedidos WHERE estado = 'cancelado'
        UNION ALL SELECT 'pares_solicitados', COALESCE((
              SELECT sum(l.cantidad) FROM lineas_pedido l JOIN pedidos p USING (id_pedido)
               WHERE p.estado <> 'cancelado'), 0)::float
        UNION ALL SELECT 'pares_vendidos', COALESCE((
              SELECT sum(l.cantidad) FROM lineas_pedido l JOIN pedidos p USING (id_pedido)
               WHERE p.estado IN ('confirmado', 'entregado')), 0)::float
        UNION ALL SELECT 'importe_ventas', COALESCE((
              SELECT sum(total) FROM pedidos WHERE estado IN ('confirmado', 'entregado')), 0)::float`)).rows;
    const modelos = (await db.query(
      `SELECT m.nombre AS modelo,
              count(DISTINCT p.id_pedido)::int AS pedidos,
              COALESCE(sum(l.cantidad) FILTER (WHERE p.id_pedido IS NOT NULL), 0)::int AS pares,
              COALESCE(sum(l.cantidad * l.precio_unitario) FILTER (WHERE p.id_pedido IS NOT NULL), 0)::float AS importe
         FROM modelos m
         LEFT JOIN lineas_pedido l ON l.id_modelo = m.id_modelo
         LEFT JOIN pedidos p ON p.id_pedido = l.id_pedido AND p.estado <> 'cancelado'
        GROUP BY m.id_modelo, m.nombre ORDER BY m.id_modelo`)).rows;
    const tallas = (await db.query(
      `SELECT l.talla, sum(l.cantidad)::int AS pares
         FROM lineas_pedido l JOIN pedidos p USING (id_pedido)
        WHERE p.estado <> 'cancelado'
        GROUP BY l.talla ORDER BY l.talla`)).rows;
    return { indicadores: Object.fromEntries(ind.map((x) => [x.indicador, x.valor])), modelos, tallas };
  });
  if (out) res.json({ ...out, regla_ventas: "Ventas = pedidos confirmados + entregados (sin cancelados ni pendientes)" });
});

// Stock bajo: variantes por debajo de un umbral (5 por defecto)
router.get("/stock-bajo", async (req, res) => {
  const umbral = Math.max(0, parseInt(req.query.umbral, 10) || 5);
  const out = await operar(req, res, "stock_bajo", async (db) => ({ filas: (await db.query(
    `SELECT m.nombre AS modelo, s.talla, s.stock_disponible
       FROM stock s JOIN modelos m USING (id_modelo)
      WHERE s.stock_disponible < $1
      ORDER BY s.stock_disponible, m.nombre, s.talla`, [umbral])).rows }),
    { detalle: (o) => `umbral=${umbral} filas=${o.filas.length}` });
  if (out) res.json({ umbral, ...out });
});

// Auditoría de la base: últimos eventos de log_eventos, con un tope de 500
router.get("/auditoria", async (req, res) => {
  const limite = Math.min(500, Math.max(1, parseInt(req.query.limite, 10) || 50));
  const out = await operar(req, res, "ver_auditoria", async (db) => {
    await db.query("SELECT comprobar_permiso('ver_auditoria')");
    return { filas: (await db.query(
      `SELECT e.id_evento, e.fecha, e.tabla, e.operacion, e.id_registro,
              COALESCE(u.username, '-') AS usuario, e.resumen
         FROM log_eventos e LEFT JOIN usuarios u USING (id_usuario)
        ORDER BY e.id_evento DESC LIMIT $1`, [limite])).rows };
  },
    { detalle: (o) => `filas=${o.filas.length}` });
  if (out) res.json(out);
});

// --------------------------------------------------------------- usuarios
// Usuarios del sistema. La función de la base devuelve también el rol y si
// están activos, pero nunca contraseñas ni hashes.
router.get("/usuarios", async (req, res) => {
  const out = await operar(req, res, "listar_usuarios", async (db) => {
    await db.query("SELECT comprobar_permiso('gestionar_usuarios')");
    return { filas: (await db.query(
      `SELECT u.id_usuario, u.username, r.nombre AS rol, u.activo, u.fecha_creacion
         FROM usuarios u JOIN roles r USING (id_rol) ORDER BY u.id_usuario`)).rows };
  },
    { detalle: (o) => `filas=${o.filas.length}` });
  if (out) res.json(out);
});

/* Tras un cambio CONFIRMADO de usuarios se regenera el JSON en otra
   transacción: si el cambio hizo ROLLBACK nunca llegamos aquí, así que el
   JSON no puede contener usuarios inexistentes. */
async function regenerarJson(req) {
  try {
    const n = await comoUsuario(req.sesion.id, exportarUsuariosJson);
    registrar({ usuario: req.sesion.usuario, rol: req.sesion.rol, accion: "json_usuarios_auto", resultado: "correcto", detalle: `usuarios=${n}` });
  } catch (err) {
    registrar({ usuario: req.sesion.usuario, rol: req.sesion.rol, accion: "json_usuarios_auto", resultado: "error", detalle: traducirError(err).mensaje });
  }
}

router.post("/usuarios", async (req, res) => {
  const { username, password, rol } = req.body || {};
  const out = await operar(req, res, "crear_usuario", async (db) => {
    await db.query("SELECT comprobar_permiso('gestionar_usuarios')");
    if (!username || String(password || "").length < 8) throw errorPublico("Usuario obligatorio y contraseña de 8 caracteres como mínimo.");
    const r = await db.query(
      `INSERT INTO usuarios (username, password_hash, id_rol)
       SELECT $1, crypt($2, gen_salt('bf', 10)), id_rol FROM roles WHERE nombre = $3
       RETURNING id_usuario AS id`,
      [String(username).trim(), String(password), rol]);
    if (!r.rows.length) throw errorPublico("Ese rol no existe.");
    return r.rows[0];
  }, { detalle: `nuevo_usuario=${String(username || "").slice(0, 30)} rol=${rol}` });
  if (!out) return;
  await regenerarJson(req);
  res.status(201).json(out);
});

router.patch("/usuarios/:id", async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const { activo, rol } = req.body || {};
  const out = await operar(req, res, "modificar_usuario", async (db) => {
    await db.query("SELECT comprobar_permiso('gestionar_usuarios')");
    const existe = await db.query("SELECT id_usuario FROM usuarios WHERE id_usuario = $1", [id]);
    if (!existe.rows.length) throw errorPublico("Ese usuario no existe.", 404);
    if (typeof activo === "boolean") await db.query("UPDATE usuarios SET activo = $2 WHERE id_usuario = $1", [id, activo]);
    if (rol) {
      const r = await db.query(
        "UPDATE usuarios SET id_rol = (SELECT id_rol FROM roles WHERE nombre = $2) WHERE id_usuario = $1 RETURNING id_rol", [id, rol]);
      if (!r.rows.length) throw errorPublico("Ese rol no existe.");
    }
    return { id, activo, rol };
  }, { detalle: `id_usuario=${id} activo=${activo} rol=${rol || "-"}` });
  if (!out) return;
  await regenerarJson(req);
  res.json(out);
});

router.post("/usuarios/exportar-json", async (req, res) => {
  const out = await operar(req, res, "exportar_usuarios_json", async (db) => {
    await db.query("SELECT comprobar_permiso('exportar_usuarios')");
    return { usuarios: await exportarUsuariosJson(db) };
  },
    { detalle: (o) => `usuarios=${o.usuarios}` });
  if (out) res.json({ ok: true, ...out });
});

// Exportación del contrato de datos (PSP + Python) con una sola instantánea:
// los siete CSV y el JSON se leen de la misma foto de la base, para que no se
// contradigan entre ellos.
router.post("/exportar-contrato", async (req, res) => {
  const out = await operar(req, res, "exportar_contrato_csv", async (db) => {
    await db.query("SELECT comprobar_permiso('consultar_pedidos')");
    return { ficheros: await exportarContrato(db) };
  }, { instantanea: true, detalle: (o) => o.ficheros.map((f) => `${f.fichero}=${f.filas}`).join(" ") });
  if (out) res.json({ ok: true, ...out });
});

module.exports = router;
