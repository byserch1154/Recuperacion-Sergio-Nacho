// conexion con postgres
const { Pool } = require("pg");

const pool = new Pool({ max: 10, idleTimeoutMillis: 30000 });

require("pg").types.setTypeParser(1082, (v) => v);

// abre una transaccion con el usuario, ejecuta fn y hace commit o rollback
async function comoUsuario(idUsuario, fn, instantanea) {
  const cliente = await pool.connect();
  try {
    if (instantanea) {
      await cliente.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    } else {
      await cliente.query("BEGIN");
    }
    // el id del usuario para los triggers de auditoria y permisos
    await cliente.query("SELECT set_config('app.id_usuario', $1, true)", [String(idUsuario)]);
    const resultado = await fn(cliente);
    await cliente.query("COMMIT");
    return resultado;
  } catch (err) {
    try { await cliente.query("ROLLBACK"); } catch (e) {}
    throw err;
  } finally {
    cliente.release();
  }
}

function consulta(sql, params) {
  return pool.query(sql, params);
}

module.exports = { pool, comoUsuario, consulta };
