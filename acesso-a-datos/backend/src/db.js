/* =============================================================
   Acceso a PostgreSQL con el driver "pg" (equivalente a JDBC en Node)
   -------------------------------------------------------------
   · Todas las consultas son PARAMETRIZADAS ($1, $2...): los valores del
     usuario nunca se concatenan en el SQL (equivale a PreparedStatement).
   · comoUsuario(id, fn) abre una TRANSACCIÓN, propaga la identidad con
       SELECT set_config('app.id_usuario', $1, true)
     (true = solo vive hasta COMMIT/ROLLBACK, seguro con el pool) y
     ejecuta fn. Si algo falla => ROLLBACK de todo (datos + auditoría).
   · La conexión siempre se devuelve al pool (finally = cierre de recursos).
============================================================= */
const { Pool } = require("pg");

// El pool guarda hasta 10 conexiones abiertas y cierra las que lleven 30 s
// sin usarse. Así cada petición reutiliza una conexión en vez de conectar
// de cero. La conexión real se abre con la primera consulta, no aquí.
const pool = new Pool({ max: 10, idleTimeoutMillis: 30000 });

// Las fechas DATE se devuelven como texto 'YYYY-MM-DD' (sin desfases de zona horaria)
require("pg").types.setTypeParser(1082, (v) => v);

/* Todo lo que hace el panel pasa por aquí:
   1. Se pide una conexión al pool.
   2. Se abre la transacción.
   3. Se le dice a PostgreSQL qué usuario está actuando.
   4. Se ejecutan las consultas de fn, todas por el mismo cliente.
   5. Si todo va bien, COMMIT: los cambios se guardan de golpe.
   6. Si algo falla, ROLLBACK: no queda nada a medias.
   7. La conexión vuelve al pool siempre, pase lo que pase.
   El true de set_config hace que la identidad dure solo esta transacción,
   así la conexión vuelve limpia y no se mezcla con el siguiente usuario. */
async function comoUsuario(idUsuario, fn, { instantanea = false } = {}) {
  const cliente = await pool.connect();
  try {
    // instantanea = REPEATABLE READ: todas las lecturas ven la misma foto de los datos
    await cliente.query(instantanea ? "BEGIN ISOLATION LEVEL REPEATABLE READ" : "BEGIN");
    // Desde aquí, las funciones y los triggers de la base ya saben quién actúa
    await cliente.query("SELECT set_config('app.id_usuario', $1, true)", [String(idUsuario)]);
    const resultado = await fn(cliente);
    await cliente.query("COMMIT");
    return resultado;
  } catch (err) {
    // Cualquier error deshace la transacción entera, datos y auditoría incluidos
    try { await cliente.query("ROLLBACK"); } catch (_) { /* conexión rota */ }
    throw err;
  } finally {
    // Sin release, la conexión se queda pillada y el pool se agota
    cliente.release();
  }
}

// Consultas sueltas, sin transacción y sin identidad: se usan en el login
// (todavía no hay usuario) y en el catálogo de la web pública (solo lectura).
const consulta = (sql, params) => pool.query(sql, params);

module.exports = { pool, comoUsuario, consulta };
