// login y sesiones del panel
const crypto = require("crypto");
const { consulta } = require("./db");
const { sesionMinutos } = require("./config");

// sesiones abiertas del panel
const sesiones = {};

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
  sesiones[token] = { id: u.id_usuario, usuario: u.username, rol: u.rol, caduca: Date.now() + sesionMinutos * 60000 };
  return { token, usuario: u.username, rol: u.rol, id: u.id_usuario };
}

function logout(token) {
  delete sesiones[token];
}

function requiereSesion(req, res, next) {
  const cab = req.headers.authorization || "";
  let token = null;
  if (cab.startsWith("Bearer ")) {
    token = cab.slice(7);
  }
  const s = sesiones[token];
  if (!s || s.caduca < Date.now()) {
    if (token) {
      delete sesiones[token];
    }
    return res.status(401).json({ error: "Inicia sesión para continuar." });
  }
  s.caduca = Date.now() + sesionMinutos * 60000;
  req.sesion = s;
  req.token = token;
  next();
}

async function permisosDe(idUsuario) {
  const r = await consulta(
    `SELECT p.operacion, p.permitido FROM usuarios u JOIN permisos p USING (id_rol)
      WHERE u.id_usuario = $1 ORDER BY p.operacion`, [idUsuario]);
  const permisos = {};
  for (const x of r.rows) {
    permisos[x.operacion] = x.permitido;
  }
  return permisos;
}

module.exports = { login, logout, requiereSesion, permisosDe };
