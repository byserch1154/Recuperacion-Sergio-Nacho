/* Formulario de contacto y solicitud.
   Las tallas y los colores de catálogo vienen de la API; la validación de
   negocio y el precio final los pone la base de datos al crear el pedido. */
const $ = (id) => document.getElementById(id);
const PARTES = [
  ["cuerpo", "Cuerpo"],
  ["franja", "Franja lateral"],
  ["puntera", "Puntera"],
  ["talon", "Talón"],
  ["suela", "Suela"],
  ["cordones", "Cordones"],
  ["acento", "Acentos y detalles"],
];
const params = new URLSearchParams(location.search);
const conServidor = location.protocol.startsWith("http");

let colores = null;
let catalogoColores = {};

/* ---------- Tallas ---------- */
function construirTallas(tallas) {
  const contenedor = $("tallas");
  contenedor.replaceChildren();
  for (const talla of tallas) {
    const caja = document.createElement("div");
    const etiqueta = document.createElement("label");
    etiqueta.htmlFor = "t" + talla;
    etiqueta.textContent = talla;
    const campo = document.createElement("input");
    campo.type = "number";
    campo.min = "0";
    campo.max = "500";
    campo.id = "t" + talla;
    campo.dataset.talla = talla;
    campo.placeholder = "0";
    campo.setAttribute("aria-label", "Pares de la talla " + talla);
    caja.append(etiqueta, campo);
    contenedor.appendChild(caja);
  }
}

const leerTallas = () =>
  [...document.querySelectorAll("#tallas input")]
    .map((campo) => ({ talla: Number(campo.dataset.talla), cantidad: parseInt(campo.value, 10) || 0 }))
    .filter((linea) => linea.cantidad > 0);

const totalPares = () => leerTallas().reduce((suma, linea) => suma + linea.cantidad, 0);

$("tallas").addEventListener("input", () => {
  $("total-pares").textContent = "Total: " + totalPares() + " pares";
});

/* ---------- Datos que llegan desde personaliza.html (GET) ---------- */
function leerParametros() {
  const modelo = params.get("modelo");
  if (!modelo) return;
  $("modelo").value = modelo;

  if (params.get("cuerpo")) {
    colores = {};
    for (const [clave] of PARTES) {
      if (clave !== "acento") colores[clave] = params.get(clave);
    }
  }

  const nombreModelo = ($("modelo").selectedOptions[0] || {}).text || modelo;
  const piezas = ["Modelo: " + nombreModelo + (colores ? " (personalizado)" : " (color de catálogo)")];
  for (const [clave, etiqueta] of PARTES) {
    if (params.get(clave)) piezas.push(etiqueta + ": " + params.get(clave));
  }
  if (params.get("detalle")) piezas.push("Texto en la suela: " + params.get("detalle"));
  if (params.get("estimado")) piezas.push("Precio estimado: " + params.get("estimado"));

  $("mensaje").value = piezas.join("\n");
  $("tipo").value = "individual";

  const talla = params.get("talla");
  const cantidad = params.get("cantidad");
  if (talla && $("t" + talla)) {
    $("t" + talla).value = cantidad || 1;
    $("total-pares").textContent = "Total: " + totalPares() + " pares";
  }
}

/* ---------- Colores de catálogo (GET /colores) ---------- */
function pintarSelectorColor() {
  const lista = catalogoColores[$("modelo").value] || [];
  const selector = $("color-catalogo");
  const anterior = selector.value || params.get("color");
  selector.replaceChildren();
  for (const color of lista) {
    const opcion = document.createElement("option");
    opcion.value = color.codigo;
    opcion.textContent = color.nombre;
    selector.appendChild(opcion);
  }
  if (lista.some((color) => color.codigo === anterior)) selector.value = anterior;
  // Un diseño personalizado ya trae sus propios colores
  $("bloque-color").hidden = colores !== null || !lista.length;
}

function aviso(texto, error) {
  const caja = $("confirmacion");
  caja.className = "mensaje visible" + (error ? " error" : "");
  caja.textContent = texto;
}

function validar() {
  const errores = [];
  if ($("nombre").value.trim().length < 2) errores.push("escribe tu nombre");
  if (!$("email").checkValidity() || !$("email").value) errores.push("revisa el correo electrónico");
  if (!$("tipo").value) errores.push("indica qué necesitas");
  const esPedido = $("tipo").value === "individual" || $("tipo").value === "equipo";
  if (esPedido && !$("modelo").value) errores.push("elige un modelo");
  if (esPedido && !leerTallas().length) errores.push("indica al menos una talla con pares");
  return { errores, esPedido };
}

$("form-contacto").addEventListener("submit", async function (evento) {
  evento.preventDefault();
  const { errores, esPedido } = validar();
  if (errores.length) return aviso("Para enviar la solicitud: " + errores.join(", ") + ".", true);

  if (!esPedido) {
    return aviso("Consulta preparada. Te responderemos por correo electrónico (demostración: las consultas generales no crean pedidos).");
  }
  if (!conServidor) {
    return aviso("Abre la web desde el servidor (npm start → http://localhost:3000) para guardar la solicitud.");
  }

  const cuerpo = {
    nombre: $("nombre").value,
    email: $("email").value,
    telefono: $("telefono").value,
    tipo_cliente:
      $("tipo").value === "equipo" && $("tipo_cliente").value === "particular"
        ? "club"
        : $("tipo_cliente").value,
    modelo: $("modelo").value,
    tallas: leerTallas(),
    colores,
    color_catalogo: colores || $("bloque-color").hidden ? null : $("color-catalogo").value,
    texto_suela: colores ? params.get("detalle") || "" : "",
  };

  $("btn-enviar").disabled = true;
  try {
    const datos = await apiSpeake.pedir("/solicitudes", { method: "POST", cuerpo });
    aviso(
      "¡Solicitud registrada! Referencia " + datos.referencia + " · " + datos.pares +
        " pares · importe orientativo " +
        Number(datos.total).toLocaleString("es-ES", { style: "currency", currency: "EUR" }) +
        ". Un comercial la revisará y confirmará el pedido."
    );
    this.reset();
    pintarSelectorColor();
    $("total-pares").textContent = "Total: 0 pares";
  } catch (error) {
    aviso(error.message, true);
  } finally {
    $("btn-enviar").disabled = false;
  }
});

$("modelo").addEventListener("change", pintarSelectorColor);

/* ---------- Arranque ---------- */
(async function arrancar() {
  if (!conServidor) {
    // Sin servidor no hay API: se dejan las tallas para poder ver el formulario.
    construirTallas(Array.from({ length: 9 }, (_, i) => 38 + i));
    return;
  }
  try {
    const opciones = await apiSpeake.pedir("/catalogo/opciones");
    construirTallas(opciones.tallas);
    leerParametros();
    catalogoColores = (await apiSpeake.pedir("/colores")).colores || {};
    pintarSelectorColor();
  } catch (error) {
    aviso(error.message, true);
  }
})();
