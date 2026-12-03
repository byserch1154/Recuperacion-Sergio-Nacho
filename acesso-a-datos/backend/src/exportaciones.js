/* =============================================================
   Exportaciones a ficheros: CSV (UTF-8 con cabecera) y JSON de usuarios
   -------------------------------------------------------------
   Esto es el puente entre la base de datos y el resto del proyecto:
   los CSV los leen los programas Java (untitled) y Python
   (sneaker-data-lab), y usuarios_sneaker.json lo leen PSP y Python.
   Escritura SEGURA: se escribe un fichero temporal y después se renombra
   (rename es atómico dentro del mismo disco). Así ningún programa lee un
   fichero a medio escribir y, si hay un error, el anterior sigue intacto.
============================================================= */
const fs = require("fs");
const path = require("path");
const { exportDir, usuariosJson } = require("./config");

// Escritura atómica: primero un .tmp-<pid>-<hora> y luego rename encima del
// destino. El fichero final cambia de golpe o no cambia nada.
function escribirSeguro(destino, contenido) {
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  const tmp = destino + ".tmp-" + process.pid + "-" + Date.now();
  fs.writeFileSync(tmp, contenido, { encoding: "utf8" });
  fs.renameSync(tmp, destino);
}

// Prepara una celda de CSV: si el valor lleva coma, comillas o salto de línea,
// se encierra entre comillas y se duplican las comillas interiores.
const celdaCsv = (v) => {
  if (v === null || v === undefined) return "";
  const s = v instanceof Date ? v.toISOString() : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

// Cabecera + una línea por fila, todo unido con saltos de línea
function aCsv(campos, filas) {
  const lineas = [campos.join(",")];
  for (const f of filas) lineas.push(campos.map((c) => celdaCsv(f[c])).join(","));
  return lineas.join("\n") + "\n";
}

// Las mismas consultas que base-de-datos/09_exportar_csv.sql y
// 07_ficha_fabricacion.sql. Esto es un contrato con PSP y Python: si cambia
// una columna aquí, hay que cambiarla también en los programas que leen los
// ficheros (python/config.py valida esas columnas al arrancar).
const CONTRATO = [
  ["ficha_fabricacion.csv",
    `SELECT p.referencia, c.nombre AS cliente, m.nombre AS modelo,
            pe.color_cuerpo, pe.color_franja, pe.color_puntera, pe.color_talon,
            pe.color_suela, pe.color_cordones, COALESCE(pe.texto_suela, '') AS texto_suela,
            l.talla, l.cantidad
       FROM lineas_pedido l
       JOIN pedidos p USING (id_pedido)
       JOIN clientes c USING (id_cliente)
       JOIN modelos m USING (id_modelo)
       JOIN personalizaciones pe USING (id_personalizacion)
      WHERE p.estado <> 'cancelado'
      ORDER BY p.referencia, l.talla`],
  ["clientes.csv",
    `SELECT id_cliente, nombre, tipo, fecha_alta FROM clientes ORDER BY id_cliente`],
  ["modelos.csv",
    `SELECT id_modelo, codigo, nombre AS modelo, categoria, precio_base
       FROM modelos ORDER BY id_modelo`],
  ["pedidos.csv",
    `SELECT id_pedido, referencia, fecha, id_cliente, estado, tipo, total
       FROM pedidos ORDER BY id_pedido`],
  ["lineas_pedido.csv",
    `SELECT id_linea, id_pedido, id_modelo, talla, cantidad, precio_unitario,
            id_personalizacion IS NOT NULL AS personalizada
       FROM lineas_pedido ORDER BY id_linea`],
  ["stock.csv",
    `SELECT id_modelo, talla, stock_disponible, fecha_corte FROM stock
      ORDER BY id_modelo, talla`],
  // Cifras de control para que Python reconcilie: solo cuentan como venta los
  // pedidos confirmados y entregados.
  ["reconciliacion_sql.csv",
    `SELECT COUNT(DISTINCT p.id_pedido) AS pedidos_venta,
            COUNT(l.id_linea) AS lineas_venta,
            SUM(l.cantidad) AS pares_venta,
            SUM(l.cantidad * l.precio_unitario) AS ingresos_venta
       FROM pedidos p JOIN lineas_pedido l ON l.id_pedido = p.id_pedido
      WHERE p.estado IN ('confirmado', 'entregado')`],
];

// Lee TODAS las vistas dentro de la misma transacción REPEATABLE READ, para
// que los CSV sean una foto coherente: no puede pasar que pedidos.csv sea de
// las 10:00 y lineas_pedido.csv de las 10:01.
// Primero se leen todas las vistas y solo al final se escriben los ficheros:
// si una consulta falla, no se ha tocado ningún CSV.
async function exportarContrato(cliente) {
  const resultados = [];
  for (const [fichero, sql] of CONTRATO) {
    const r = await cliente.query(sql);
    resultados.push([fichero, aCsv(r.fields.map((f) => f.name), r.rows), r.rowCount]);
  }
  // Solo se escriben si TODAS las consultas han ido bien
  for (const [fichero, csv] of resultados) escribirSeguro(path.join(exportDir, fichero), csv);
  return resultados.map(([fichero, , filas]) => ({ fichero, filas }));
}

// usuarios_sneaker.json: lista estable de objetos, SIN contraseñas ni hashes.
// Se comprueba que el texto generado se puede volver a leer antes de guardarlo.
async function exportarUsuariosJson(cliente) {
  const r = await cliente.query(
    `SELECT u.id_usuario, u.username, r.nombre AS rol, u.activo, u.fecha_creacion
       FROM usuarios u JOIN roles r USING (id_rol) ORDER BY u.id_usuario`);
  const usuarios = r.rows.map((u) => ({
    id_usuario: u.id_usuario,
    username: u.username,
    rol: u.rol,
    activo: u.activo,
    fecha_creacion: new Date(u.fecha_creacion).toISOString(),
  }));
  const texto = JSON.stringify(usuarios, null, 2) + "\n";
  JSON.parse(texto); // comprobación: el JSON se puede volver a leer
  escribirSeguro(usuariosJson, texto);
  return usuarios.length;
}

module.exports = { aCsv, escribirSeguro, exportarContrato, exportarUsuariosJson };
