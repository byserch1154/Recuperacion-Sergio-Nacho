/* =============================================================
   SPEAKE · Sneaker Factory · Servidor Express
   -------------------------------------------------------------
   http://localhost:3000/            -> web corporativa (estaticos/sitio)
   http://localhost:3000/gestion/    -> panel de gestión (login por rol)
   http://localhost:3000/api/...     -> API REST conectada a PostgreSQL
   Arranque:  npm install  &&  npm start
============================================================= */
// Orden de carga: primero la configuración, después la base de datos.
// db.js todavía no abre conexión: el pool la abre con la primera consulta.
const express = require("express");
const cfg = require("./config");
const { pool } = require("./db");

// app es la aplicación en memoria; ponerla a escuchar es el último paso (abajo)
const app = express();
app.disable("x-powered-by"); // no se anuncia al mundo qué servidor somos
// Permite leer cuerpos JSON en req.body, con un tope de 100 kB por petición
app.use(express.json({ limit: "100kb" }));

// Middleware que se ejecuta en TODAS las peticiones antes de llegar a las rutas.
// Cabeceras básicas de seguridad: el navegador no adivina el tipo de fichero,
// la web no se puede meter en un iframe y no se manda el Referer a otros sitios.
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  next();
});

// Comprobación rápida de que el servidor y la base de datos responden.
// Es la primera prueba que se hace después de npm start: si esto da ok,
// la conexión con PostgreSQL está bien configurada en el .env.
app.get("/api/salud", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, bd: "conectada", hora: new Date().toISOString() });
  } catch (err) {
    res.status(503).json({ ok: false, bd: "sin conexión", error: err.code || err.message });
  }
});

// Aquí se reparte todo /api/... entre dos routers: el público (lo usa la web
// corporativa, sin login) y el de gestión (lo usa el panel, con token).
// publico va primero porque sus rutas no necesitan sesión.
app.use("/api", require("./routes/publico"));
app.use("/api", require("./routes/gestion"));
// Si ninguno de los dos reconoce la ruta, se responde en JSON y no en HTML,
// que es lo que espera cualquier fetch.
app.use("/api", (req, res) => res.status(404).json({ error: "Ruta de API no encontrada" }));

// Ficheros estáticos: el panel en /gestion/ y la web corporativa en la raíz.
// extensions: ["html"] permite pedir /producto y que devuelva producto.html
// sin tener que escribir la extensión.
app.use("/gestion", express.static(cfg.panelDir));
app.use("/", express.static(cfg.webDir, { extensions: ["html"] }));

// Último recurso: si algo lanza un error que ninguna ruta ha capturado,
// Express cae aquí. Se distingue el JSON mal formado (culpa del cliente,
// 400) del resto (fallo nuestro, 500).
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "JSON mal formado" });
  console.error(err);
  res.status(500).json({ error: "Error interno" });
});

// Solo se pone a escuchar si este fichero se ejecuta directamente (npm start).
// Los tests lo importan y usan la app sin abrir ningún puerto.
if (require.main === module) {
  app.listen(cfg.puerto, () => {
    console.log(`SPEAKE backend escuchando en http://localhost:${cfg.puerto}`);
    console.log(`  Web:     http://localhost:${cfg.puerto}/`);
    console.log(`  Gestión: http://localhost:${cfg.puerto}/gestion/`);
    console.log(`  Web servida desde: ${cfg.webDir}`);
  });
}

module.exports = app;
