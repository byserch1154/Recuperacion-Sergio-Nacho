// log de actividad en logs/actividad_sneaker.txt
const fs = require("fs");
const path = require("path");
const { logDir } = require("./config");

fs.mkdirSync(logDir, { recursive: true });
const FICHERO = path.join(logDir, "actividad_sneaker.txt");

// quita saltos de linea y barras para que cada accion ocupe una linea
function limpiar(v) {
  if (v === null || v === undefined) {
    v = "";
  }
  return String(v).replace(/[\r\n|]+/g, " ").trim();
}

// añade una linea al final del txt
function registrar(datos) {
  const usuario = datos.usuario || "anonimo";
  const rol = datos.rol || "-";
  const linea = [
    new Date().toISOString(),
    "usuario=" + limpiar(usuario),
    "rol=" + limpiar(rol),
    "accion=" + limpiar(datos.accion),
    "resultado=" + limpiar(datos.resultado),
    limpiar(datos.detalle),
  ].join(" | ");
  fs.appendFileSync(FICHERO, linea + "\n", { encoding: "utf8" });
}

function describirFiltros(f) {
  const partes = [];
  for (const clave in f) {
    const valor = f[clave];
    if (valor === null || valor === undefined || valor === "") {
      continue;
    }
    if (clave === "cliente") {
      partes.push("cliente:[texto]");
    } else {
      partes.push(clave + ":" + valor);
    }
  }
  if (partes.length === 0) {
    return "filtros=ninguno";
  }
  return "filtros=" + partes.join(",");
}

module.exports = { registrar, describirFiltros, FICHERO };
