const { Pool } = require("pg");

const pool = new Pool({ max: 10, idleTimeoutMillis: 30000 });

require("pg").types.setTypeParser(1082, (v) => v);

async function comoUsuario(idUsuario, fn, { instantanea = false } = {}) {
  const cliente = await pool.connect();
  try {
    await cliente.query(instantanea ? "BEGIN ISOLATION LEVEL REPEATABLE READ" : "BEGIN");
    await cliente.query("SELECT set_config('app.id_usuario', $1, true)", [String(idUsuario)]);
    const resultado = await fn(cliente);
    await cliente.query("COMMIT");
    return resultado;
  } catch (err) {
    try { await cliente.query("ROLLBACK"); } catch (_) {  }
    throw err;
  } finally {
    cliente.release();
  }
}

const consulta = (sql, params) => pool.query(sql, params);

module.exports = { pool, comoUsuario, consulta };
