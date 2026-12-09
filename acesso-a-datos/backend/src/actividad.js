const fs = require("fs");
const path = require("path");
const { logDir } = require("./config");

fs.mkdirSync(logDir, { recursive: true });
const FICHERO = path.join(logDir, "actividad_sneaker.txt");

const limpiar = (v) => String(v ?? "").replace(/[\r\n|]+/g, " ").trim();

function registrar({ usuario = "anonimo", rol = "-", accion, resultado, detalle = "" }) {
  const linea = [
    new Date().toISOString(),
    "usuario=" + limpiar(usuario),
    "rol=" + limpiar(rol),
    "accion=" + limpiar(accion),
    "resultado=" + limpiar(resultado),
    limpiar(detalle),
  ].join(" | ");
  fs.appendFileSync(FICHERO, linea + "\n", { encoding: "utf8" });
}

function describirFiltros(f) {
  const partes = Object.entries(f).filter(([, v]) => v !== null && v !== undefined && v !== "");
  return partes.length ? "filtros=" + partes.map(([k, v]) => `${k}:${k === "cliente" ? "[texto]" : v}`).join(",") : "filtros=ninguno";
}

module.exports = { registrar, describirFiltros, FICHERO };
