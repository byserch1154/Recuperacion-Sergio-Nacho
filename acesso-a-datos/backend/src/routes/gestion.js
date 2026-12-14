// rutas del panel de gestion
const express = require("express");
const { comoUsuario, consulta } = require("../db");
const auth = require("../auth");
const { registrar, describirFiltros } = require("../actividad");
const { traducirError, errorPublico } = require("../errores");
const { aCsv, exportarContrato, exportarUsuariosJson } = require("../exportaciones");
const odoo = require("../odoo");

const router = express.Router();

// ejecuta una operacion del panel y la apunta en el log
async function operar(req, res, accion, fn, opciones) {
  const s = req.sesion;
  let detalle = "";
  let instantanea = false;
  if (opciones) {
    detalle = opciones.detalle;
    instantanea = opciones.instantanea;
  }
  try {
    const salida = await comoUsuario(s.id, fn, instantanea);
    let info = detalle || "";
    if (typeof detalle === "function") {
      info = detalle(salida);
    }
    let resultado = "correcto";
    if (salida && Array.isArray(salida.filas) && salida.filas.length === 0) {
      resultado = "vacio";
    }
    registrar({ usuario: s.usuario, rol: s.rol, accion, resultado, detalle: info });
    return salida;
  } catch (err) {
    const t = traducirError(err);
    let info = "";
    if (typeof detalle === "string" && detalle) {
      info = detalle + " ";
    }
    registrar({ usuario: s.usuario, rol: s.rol, accion, resultado: t.resultado, detalle: info + "motivo=" + t.mensaje.slice(0, 140) });
    res.status(t.http).json({ error: t.mensaje });
    return undefined;
  }
}

// login y sesion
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

const RUTAS_PRIVADAS = ["/logout", "/me", "/pedidos", "/odoo", "/clientes",
  "/indicadores", "/stock-bajo", "/auditoria", "/usuarios", "/exportar-contrato"];
router.use(RUTAS_PRIVADAS, auth.requiereSesion);

router.post("/logout", (req, res) => {
  registrar({ usuario: req.sesion.usuario, rol: req.sesion.rol, accion: "logout", resultado: "correcto" });
  auth.logout(req.token);
  res.json({ ok: true });
});

router.get("/me", async (req, res) => {
  res.json({ usuario: req.sesion.usuario, rol: req.sesion.rol, permisos: await auth.permisosDe(req.sesion.id) });
});

const ESTADOS = ["pendiente", "confirmado", "entregado", "cancelado"];
const esFecha = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);

// filtros de la busqueda de pedidos
function leerFiltros(q) {
  const f = {
    cliente: (q.cliente || "").trim() || null,
    modelo: (q.modelo || "").trim() || null,
    estado: ESTADOS.includes(q.estado) ? q.estado : null,
    desde: esFecha(q.desde || "") ? q.desde : null,
    hasta: esFecha(q.hasta || "") ? q.hasta : null,
  };
  if (f.desde && f.hasta && f.desde > f.hasta) throw errorPublico("La fecha desde es posterior a hasta.");
  return f;
}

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
    ORDER BY p.fecha DESC, p.id_pedido DESC`;
const paramsBuscar = (f) => [f.cliente, f.modelo, f.estado, f.desde, f.hasta];

// pedidos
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

async function estadosOdoo() {
  try {
    const r = await consulta(
      `SELECT p.referencia, o.pedido_odoo, o.estado, o.mensaje
         FROM pedidos_odoo o JOIN pedidos p USING (id_pedido)`);
    const estados = {};
    for (const x of r.rows) {
      estados[x.referencia] = x;
    }
    return estados;
  } catch (err) {
    return {};
  }
}

router.get("/pedidos/export.csv", async (req, res) => {
  let f;
  try { f = leerFiltros(req.query); } catch (e) { return res.status(400).json({ error: e.message }); }
  const out = await operar(req, res, "exportar_csv_pedidos", async (db) => ({ filas: (await db.query(SQL_BUSCAR, paramsBuscar(f))).rows }),
    { detalle: (o) => `${describirFiltros(f)} filas=${o.filas.length}` });
  if (!out) return;
  const csv = aCsv(["referencia", "fecha", "cliente", "estado", "tipo", "pares", "total"], out.filas);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="pedidos_filtrados_${Date.now()}.csv"`);
  res.send("﻿" + csv);
});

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

router.post("/pedidos", async (req, res) => {
  const b = req.body || {};
  const lineas = Array.isArray(b.lineas) ? b.lineas : [];
  const out = await operar(req, res, "crear_pedido", async (db) => {
    if (!lineas.length) throw errorPublico("Añade al menos una línea.");
    const idCliente = parseInt(b.id_cliente, 10);
    const cli = await db.query("SELECT id_cliente FROM clientes WHERE id_cliente = $1", [idCliente]);
    if (!cli.rows.length) throw errorPublico("Ese cliente no existe.");
    const custom = lineas.some((l) => l.colores && l.colores.cuerpo);
    const p = await db.query(
      "INSERT INTO pedidos (id_cliente, tipo, creado_por) VALUES ($1, $2, $3) RETURNING id_pedido, referencia",
      [idCliente, custom ? "custom" : "estandar", req.sesion.id]);
    for (const l of lineas) {
      const m = await db.query("SELECT id_modelo, precio_base::float AS precio_base FROM modelos WHERE codigo = $1", [l.modelo]);
      if (!m.rows.length) throw errorPublico(`Modelo "${l.modelo}" inexistente.`);
      if (!Number.isInteger(Number(l.cantidad)) || Number(l.cantidad) <= 0) throw errorPublico(`Cantidad no válida en la talla ${l.talla}.`);
      if (!Number.isInteger(Number(l.talla))) throw errorPublico(`Talla no válida: ${l.talla}.`);
      const c = l.colores || {};
      const texto = (l.texto_suela || "").trim().toUpperCase() || null;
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
  if (estado === "confirmado" && odoo.activo()) out.odoo = await enviarAOdoo(req, ref);
  res.json(out);
});

// odoo
router.post("/pedidos/:ref/odoo", async (req, res) => {
  if (!odoo.activo()) return res.status(400).json({ error: "La integración con Odoo no está configurada en .env." });
  const r = await enviarAOdoo(req, String(req.params.ref).toUpperCase());
  if (r.estado === "enviado") {
    return res.json(r);
  }
  r.error = r.mensaje;
  if (r.rechazado) {
    res.status(400).json(r);
  } else {
    res.status(502).json(r);
  }
});

router.get("/odoo/estado", async (req, res) => {
  res.json(await odoo.comprobar());
});

async function enviarAOdoo(req, ref) {
  const s = req.sesion;
  let resultado;
  let filas;
  try {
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

// clientes, indicadores y stock bajo
router.get("/clientes", async (req, res) => {
  const out = await operar(req, res, "listar_clientes", async (db) => {
    await db.query("SELECT comprobar_permiso('consultar_pedidos')");
    return { filas: (await db.query("SELECT id_cliente, nombre, tipo FROM clientes ORDER BY nombre")).rows };
  }, { detalle: (o) => `filas=${o.filas.length}` });
  if (out) res.json(out);
});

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
    const indicadores = {};
    for (const x of ind) {
      indicadores[x.indicador] = x.valor;
    }
    return { indicadores, modelos, tallas };
  });
  if (out) {
    out.regla_ventas = "Ventas = pedidos confirmados + entregados (sin cancelados ni pendientes)";
    res.json(out);
  }
});

router.get("/stock-bajo", async (req, res) => {
  const umbral = Math.max(0, parseInt(req.query.umbral, 10) || 5);
  const out = await operar(req, res, "stock_bajo", async (db) => ({ filas: (await db.query(
    `SELECT m.nombre AS modelo, s.talla, s.stock_disponible
       FROM stock s JOIN modelos m USING (id_modelo)
      WHERE s.stock_disponible < $1
      ORDER BY s.stock_disponible, m.nombre, s.talla`, [umbral])).rows }),
    { detalle: (o) => `umbral=${umbral} filas=${o.filas.length}` });
  if (out) {
    out.umbral = umbral;
    res.json(out);
  }
});

// auditoria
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

// usuarios y json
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
  if (out) {
    out.ok = true;
    res.json(out);
  }
});

// csv para python y psp
router.post("/exportar-contrato", async (req, res) => {
  const out = await operar(req, res, "exportar_contrato_csv", async (db) => {
    await db.query("SELECT comprobar_permiso('consultar_pedidos')");
    return { ficheros: await exportarContrato(db) };
  }, { instantanea: true, detalle: (o) => o.ficheros.map((f) => `${f.fichero}=${f.filas}`).join(" ") });
  if (out) {
    out.ok = true;
    res.json(out);
  }
});

module.exports = router;
