/* Traduce los errores de PostgreSQL a mensajes comprensibles + código HTTP.
   El código (42501, 23514, P0001...) lo pone PostgreSQL: es su forma de
   decir qué ha fallado. Aquí solo se convierte en el estado HTTP correcto
   y en un mensaje que se le pueda enseñar al usuario tal cual.
   Los permisos y las reglas se comprueban EN LA BASE DE DATOS (triggers y
   funciones); este fichero no decide nada, solo traduce. */
function traducirError(err) {
  const codigo = err && err.code;
  const msg = (err && err.message) || "Error desconocido";
  switch (codigo) {
    case "42501": return { http: 403, resultado: "rechazado", mensaje: msg };            // permiso denegado
    case "28000": return { http: 401, resultado: "rechazado", mensaje: "Sesión no válida: vuelve a iniciar sesión." };
    case "23514": return { http: 409, resultado: "rechazado", mensaje: msg.startsWith("Stock") ? msg : "Dato no válido: " + msg };
    case "23503": return { http: 400, resultado: "rechazado", mensaje: "Referencia inexistente (cliente, modelo o pedido)." };
    case "23505": return { http: 409, resultado: "rechazado", mensaje: "Ya existe un registro con esos datos." };
    case "22P02":
    case "22007":
    case "22008": return { http: 400, resultado: "rechazado", mensaje: "Formato de dato incorrecto." };
    case "P0001":
      // Los triggers y funciones de la base lanzan RAISE EXCEPTION sin código
      // propio, así que el mensaje es lo único que distingue un permiso de un
      // stock insuficiente. Se traduce aquí para no perder el 403 y el 409.
      if (/permiso/i.test(msg)) return { http: 403, resultado: "rechazado", mensaje: msg };
      if (/stock/i.test(msg)) return { http: 409, resultado: "rechazado", mensaje: msg };
      return { http: 400, resultado: "rechazado", mensaje: msg };
    case "ECONNREFUSED":
    case "57P01":
    case "08006": return { http: 503, resultado: "error", mensaje: "No hay conexión con la base de datos." };
    default:
      // Errores no previstos. Si el error se creó con errorPublico() se puede
      // enseñar su mensaje; si no, se tapa con un 500 genérico.
      if (err && err.publico) return { http: err.http || 400, resultado: "rechazado", mensaje: msg };
      return { http: 500, resultado: "error", mensaje: "Error interno: " + msg };
  }
}

// Error de validación propio, lanzado antes de llegar a la base de datos
// (por ejemplo, una talla que no es un número). Se marca con publico = true
// para que su mensaje se enseñe tal cual en vez de un "Error interno".
function errorPublico(mensaje, http = 400) {
  const e = new Error(mensaje);
  e.publico = true;
  e.http = http;
  return e;
}

module.exports = { traducirError, errorPublico };
