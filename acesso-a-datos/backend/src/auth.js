/* =============================================================
   Autenticación del panel de gestión
   -------------------------------------------------------------
   · La contraseña se comprueba EN PostgreSQL con crypt() (bcrypt + sal,
     pgcrypto). Node nunca ve ni guarda el hash: el hash sale de la base y
     la comparación la hace ella.
   · Tras el login se genera un token aleatorio (crypto.randomBytes) que el
     navegador envía en la cabecera Authorization: Bearer <token>.
   · El token solo identifica la sesión. Los PERMISOS se comprueban en la
     base de datos en cada operación (comprobar_permiso), así que aunque
     alguien manipule la interfaz o llame a la API a mano, no puede hacer
     nada que su rol no tenga permitido.
============================================================= */
const crypto = require("crypto");
const { consulta } = require("./db");
const { sesionMinutos } = require("./config");

// Sesiones vivas en la memoria del servidor: token -> { id, usuario, rol, caduca }.
// Al reiniciar el servidor se vacía y todo el mundo tiene que volver a entrar.
const sesiones = new Map(); // token -> { id, usuario, rol, caduca }

/* Login en dos pasos:
   1. PostgreSQL compara la contraseña con el hash guardado (crypt + sal).
      Node no ve el hash en ningún momento, así que no puede filtrarlo. La
      cuenta tiene que estar activa: un usuario desactivado no entra.
   2. Si coincide se genera un token aleatorio de 32 bytes y se guarda la
      sesión con su hora de caducidad. */
async function login(username, password) {
  const r = await consulta(
    `SELECT u.id_usuario, u.username, r.nombre AS rol
       FROM usuarios u JOIN roles r USING (id_rol)
      WHERE u.username = $1 AND u.activo
        AND u.password_hash = crypt($2, u.password_hash)`,
    [username, password]
  );
  if (!r.rows.length) return null;
  const u = r.rows[0];
  const token = crypto.randomBytes(32).toString("hex");
  sesiones.set(token, { id: u.id_usuario, usuario: u.username, rol: u.rol, caduca: Date.now() + sesionMinutos * 60000 });
  return { token, usuario: u.username, rol: u.rol, id: u.id_usuario };
}

// Salir es solo borrar el token del mapa: desde ese momento da 401
function logout(token) { sesiones.delete(token); }

// Middleware que va delante de todas las rutas del panel menos el login.
// Lee la cabecera "Authorization: Bearer <token>", busca la sesión y, si no
// existe o ha caducado, corta con un 401 antes de ejecutar nada más.
function requiereSesion(req, res, next) {
  const cab = req.headers.authorization || "";
  const token = cab.startsWith("Bearer ") ? cab.slice(7) : null;
  const s = token && sesiones.get(token);
  if (!s || s.caduca < Date.now()) {
    if (token) sesiones.delete(token);
    return res.status(401).json({ error: "Inicia sesión para continuar." });
  }
  s.caduca = Date.now() + sesionMinutos * 60000; // renovación por actividad
  // Se deja la sesión en req para que cada ruta sepa quién está actuando
  req.sesion = s;
  req.token = token;
  next();
}

// Permisos del rol en forma de objeto { operacion: true/false }.
// Solo sirven para enseñar u ocultar botones en el panel: la comprobación
// de verdad la hace PostgreSQL con comprobar_permiso en cada operación.
async function permisosDe(idUsuario) {
  const r = await consulta(
    `SELECT p.operacion, p.permitido FROM usuarios u JOIN permisos p USING (id_rol)
      WHERE u.id_usuario = $1 ORDER BY p.operacion`, [idUsuario]);
  return Object.fromEntries(r.rows.map((x) => [x.operacion, x.permitido]));
}

module.exports = { login, logout, requiereSesion, permisosDe };
