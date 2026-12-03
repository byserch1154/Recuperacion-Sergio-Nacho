// Cliente de la API para la web. Único sitio donde se escribe fetch:
// aquí viven la URL base y el formato de error.
(function () {
  "use strict";
  const BASE = window.SPEAKE_API || "/api";

  async function pedir(ruta, opciones = {}) {
    let respuesta;
    try {
      respuesta = await fetch(BASE + ruta, {
        method: opciones.method || "GET",
        headers: { "Content-Type": "application/json" },
        body: opciones.cuerpo ? JSON.stringify(opciones.cuerpo) : undefined,
      });
    } catch (_) {
      throw new Error("No hay conexión con el servidor de SPEAKE.");
    }
    const tipo = respuesta.headers.get("content-type") || "";
    const datos = tipo.includes("json") ? await respuesta.json() : await respuesta.text();
    if (!respuesta.ok) throw new Error((datos && datos.error) || "Error " + respuesta.status);
    return datos;
  }

  window.apiSpeake = { pedir };
})();
