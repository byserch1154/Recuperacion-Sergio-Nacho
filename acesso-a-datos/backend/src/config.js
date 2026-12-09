// configuracion leida del .env
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const raiz = path.join(__dirname, "..");
function ruta(variable, porDefecto) {
  return path.resolve(raiz, process.env[variable] || porDefecto);
}

module.exports = {
  puerto: Number(process.env.PORT || 3000),
  webDir: ruta("WEB_DIR", "./estaticos/sitio"),
  panelDir: path.join(raiz, "panel"),
  logDir: ruta("LOG_DIR", "./logs"),
  exportDir: ruta("EXPORT_DIR", "./data/export"),
  usuariosJson: ruta("USUARIOS_JSON", "./data/usuarios_sneaker.json"),
  sesionMinutos: Number(process.env.SESION_MINUTOS || 120),
  webUsuario: process.env.WEB_USUARIO || "comercial1",
  odoo: {
    url: process.env.ODOO_URL || "",
    db: process.env.ODOO_DB || "",
    user: process.env.ODOO_USER || "",
    password: process.env.ODOO_PASSWORD || "",
    confirmar: process.env.ODOO_CONFIRMAR !== "0",
    timeoutMs: Number(process.env.ODOO_TIMEOUT_MS || 15000),
  },
};
