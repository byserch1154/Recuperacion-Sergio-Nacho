/* =============================================================
   PASO 1 DEL ARRANQUE: leer la configuración
   -------------------------------------------------------------
   Este es el primer módulo que se ejecuta, porque server.js lo importa
   antes de nada. Su trabajo es cargar el fichero .env que está junto a
   package.json y dejar preparadas las rutas y los datos que necesitan
   todos los demás módulos.
   Si al .env le falta algo, el servidor arranca igual: lo que falla
   después es solo la función que necesitaba ese dato. Por ejemplo, sin
   ODOO_URL la integración con Odoo se queda apagada, pero el panel y la
   web siguen funcionando.
   Las credenciales no están escritas en el código, solo en .env.
============================================================= */
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

// __dirname es la carpeta src, así que ".." es la raíz del backend.
// Se usa siempre ruta absoluta: el servidor funciona igual aunque se
// arranque desde otra carpeta.
const raiz = path.join(__dirname, "..");
// ruta() toma el nombre de una variable de .env, la convierte en ruta
// absoluta y, si la variable no existe, usa el valor por defecto.
const ruta = (v, porDefecto) => path.resolve(raiz, process.env[v] || porDefecto);

// Todo lo que hay aquí lo importan los demás ficheros con require("./config")
module.exports = {
  puerto: Number(process.env.PORT || 3000),                 // dónde escucha Express (3000)
  webDir: ruta("WEB_DIR", "./estaticos/sitio"),             // copia de la web, servida en /
  panelDir: path.join(raiz, "panel"),                       // panel interno, servido en /gestion
  logDir: ruta("LOG_DIR", "./logs"),                        // aquí se escribe actividad_sneaker.txt
  exportDir: ruta("EXPORT_DIR", "./data/export"),           // aquí caen los CSV del contrato de datos
  usuariosJson: ruta("USUARIOS_JSON", "./data/usuarios_sneaker.json"), // JSON que leen PSP y Python
  sesionMinutos: Number(process.env.SESION_MINUTOS || 120), // minutos que dura el token del panel
  // Usuario con el que se firman las altas que llegan de la web: no hay login
  // de cliente, así que los pedidos de la web necesitan una identidad de la
  // base con permiso "crear_pedido" (Comercial o Administrador).
  webUsuario: process.env.WEB_USUARIO || "comercial1",
  // Integración con Odoo (opcional): si falta algún dato, no se envía nada
  odoo: {
    url: process.env.ODOO_URL || "",                    // por ejemplo http://servidor-odoo:8069
    db: process.env.ODOO_DB || "",                      // base de datos dentro de Odoo
    user: process.env.ODOO_USER || "",                  // usuario de Odoo
    password: process.env.ODOO_PASSWORD || "",          // contraseña o clave API (solo en .env)
    confirmar: process.env.ODOO_CONFIRMAR !== "0",      // con "0" crea el pedido pero no lo confirma
    timeoutMs: Number(process.env.ODOO_TIMEOUT_MS || 15000), // corte si Odoo no contesta a tiempo
  },
  // La base de datos NO se configura aquí: el driver pg lee del entorno
  // PGHOST, PGPORT, PGDATABASE, PGUSER y PGPASSWORD (los pone el .env;
  // PGPASSWORD solo si el servidor la pide).
};
