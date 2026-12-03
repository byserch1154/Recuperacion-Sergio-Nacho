/* Configurador de personaliza.html.
   Los modelos, los colores, las tallas y las partes vienen de la API, y el
   precio lo calcula el servidor con la función de la base (POST /presupuesto).
   Aquí solo queda presentación: la paleta de colores a hex y el dibujo SVG. */
const COLORES_HEX = {
  Negro: "#171a20",
  Blanco: "#f5f7fa",
  "Azul eléctrico": "#1683ff",
  Rojo: "#e23a48",
  Verde: "#1fb36b",
  Amarillo: "#f5c542",
  Naranja: "#f2813b",
  Gris: "#8d94a3",
};

/* El acento es un detalle del dibujo: no se guarda en la base ni viaja al pedido. */
const PARTE_ACENTO = { clave: "acento", etiqueta: "Acentos y detalles" };

const $ = (id) => document.getElementById(id);
const hexDe = (nombre) => COLORES_HEX[nombre] || COLORES_HEX.Negro;
const contraste = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const luz = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return luz > 0.55 ? "#171a20" : "#f5f7fa";
};
const NS = "http://www.w3.org/2000/svg";
const euros = (n) => Number(n).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
const form = $("form-custom");

let opciones = { colores: [], partes: [] };
let partesVisibles = [];
let modelos = {};
let pedidoPendiente = null;
let resumenBase = "";

/* ---------- Construcción del formulario ---------- */
function construirModelos() {
  const contenedor = $("modelos");
  contenedor.replaceChildren();
  for (const [clave, modelo] of Object.entries(modelos)) {
    const etiqueta = document.createElement("label");
    etiqueta.className = "modelo-op";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "modelo";
    radio.value = clave;
    const texto = document.createElement("span");
    texto.textContent = modelo.nombre.replace("SPEAKE ", "").toUpperCase();
    const categoria = document.createElement("small");
    categoria.textContent = modelo.cat;
    texto.appendChild(categoria);
    etiqueta.append(radio, texto);
    contenedor.appendChild(etiqueta);
  }
}

function construirPartes() {
  const contenedor = $("partes");
  contenedor.replaceChildren();
  partesVisibles.forEach((parte, indice) => {
    const grupo = document.createElement("fieldset");
    grupo.className = "grupo";
    const leyenda = document.createElement("legend");
    leyenda.textContent = indice + 2 + ". " + parte.etiqueta;
    const actual = document.createElement("span");
    actual.className = "parte-actual";
    actual.id = "actual-" + parte.clave;
    leyenda.appendChild(actual);
    const muestras = document.createElement("div");
    muestras.className = "muestras";
    for (const color of opciones.colores) {
      const etiqueta = document.createElement("label");
      etiqueta.className = "muestra";
      etiqueta.title = color;
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = parte.clave;
      radio.value = color;
      radio.setAttribute("aria-label", parte.etiqueta + ": " + color);
      const punto = document.createElement("span");
      punto.style.background = hexDe(color);
      etiqueta.append(radio, punto);
      muestras.appendChild(etiqueta);
    }
    grupo.append(leyenda, muestras);
    contenedor.appendChild(grupo);
  });
}

/* ---------- Dibujo ---------- */
function dibujarForma(clave) {
  const forma = window.SPEAKE_FORMAS[clave];
  const contenedor = $("capas");
  contenedor.replaceChildren();
  for (const capa of forma.capas) {
    if (capa.p === "cordones") {
      const grupo = document.createElementNS(NS, "g");
      grupo.setAttribute("id", "g-cordones");
      grupo.setAttribute("fill", "none");
      grupo.setAttribute("stroke-width", "7");
      grupo.setAttribute("stroke-linecap", "round");
      for (const tramo of forma.lazos) {
        for (let i = 0; i < tramo.n; i++) {
          const x = tramo.x0 + tramo.dx * i;
          const y = tramo.y0 + tramo.dy * i;
          const linea = document.createElementNS(NS, "line");
          linea.setAttribute("x1", x + tramo.a[0]);
          linea.setAttribute("y1", y + tramo.a[1]);
          linea.setAttribute("x2", x + tramo.b[0]);
          linea.setAttribute("y2", y + tramo.b[1]);
          grupo.appendChild(linea);
        }
      }
      contenedor.appendChild(grupo);
      continue;
    }
    const elemento = document.createElementNS(NS, "path");
    elemento.setAttribute("d", capa.d);
    if (capa.p === "linea") {
      elemento.setAttribute("fill", "none");
      elemento.setAttribute("stroke", "rgba(130,150,180,.45)");
      elemento.setAttribute("stroke-width", "1.5");
      elemento.setAttribute("stroke-linecap", "round");
    } else if (capa.p === "fijo") {
      elemento.setAttribute("fill", capa.fill);
    } else {
      elemento.dataset.parte = capa.p;
      elemento.setAttribute("stroke", "rgba(130,150,180,.5)");
      elemento.setAttribute("stroke-width", "1.5");
      elemento.setAttribute("stroke-linejoin", "round");
    }
    contenedor.appendChild(elemento);
  }
  $("t-detalle").setAttribute("x", 310);
  $("t-detalle").setAttribute("y", forma.textoY);
}

const valor = (parte) => {
  const elegido = form.querySelector('input[name="' + parte + '"]:checked');
  return elegido ? elegido.value : opciones.colores[0];
};

/* ---------- Precio y resumen ---------- */
function pintarPrecio(datos) {
  const cantidad = Number($("cantidad").value) || 1;
  $("precio-total").textContent = euros(datos.total);
  $("precio-nota").textContent =
    cantidad > 1 ? euros(datos.precio_unitario) + " / par · orientativo" : "Precio orientativo";
  $("estimado").value = datos.total + " €";
  $("resumen").textContent = resumenBase + " · Estimado " + euros(datos.total) + ".";
}

function pedirPresupuesto(clave, cantidad, texto) {
  clearTimeout(pedidoPendiente);
  pedidoPendiente = setTimeout(async () => {
    try {
      const datos = await apiSpeake.pedir("/presupuesto", {
        method: "POST",
        cuerpo: { modelo: clave, cantidad, custom: true, texto },
      });
      pintarPrecio(datos);
    } catch (error) {
      $("precio-total").textContent = "—";
      $("precio-nota").textContent = "Sin conexión con el servidor";
      $("estimado").value = "";
      $("resumen").textContent = error.message;
    }
  }, 250);
}

function actualizar() {
  const clave = valor("modelo");
  const modelo = modelos[clave] || Object.values(modelos)[0];
  if (!modelo) return;
  const colores = {};
  for (const parte of partesVisibles) {
    colores[parte.clave] = valor(parte.clave);
    $("actual-" + parte.clave).textContent = "· " + colores[parte.clave];
  }
  document.querySelectorAll("#capas [data-parte]").forEach((elemento) => {
    elemento.setAttribute("fill", hexDe(colores[elemento.dataset.parte]));
  });
  const cordones = $("g-cordones");
  if (cordones) cordones.setAttribute("stroke", hexDe(colores.cordones));

  const texto = $("detalle").value.trim();
  const grabado = $("t-detalle");
  grabado.textContent = texto.toUpperCase();
  grabado.setAttribute("fill", contraste(hexDe(colores.suela)));
  actualizarFoto(clave, modelo);

  const cantidad = Math.min(500, Math.max(1, parseInt($("cantidad").value, 10) || 1));
  $("preview-nombre").textContent = modelo.nombre.toUpperCase();
  $("preview-cat").textContent = modelo.cat + " · PERSONALIZADO";
  const talla = $("talla").value || "sin seleccionar";
  resumenBase =
    "Tu diseño: " + modelo.nombre +
    " · " + partesVisibles.map((parte) => parte.etiqueta + " " + colores[parte.clave].toLowerCase()).join(" · ") +
    " · Talla " + talla + " · " + cantidad + (cantidad === 1 ? " par" : " pares") +
    (texto ? " · Texto: " + texto : "");
  $("resumen").textContent = resumenBase;
  pedirPresupuesto(clave, cantidad, texto);
}

function aplicarModelo(clave) {
  const modelo = modelos[clave];
  if (!modelo) return;
  form.querySelector('input[name="modelo"][value="' + clave + '"]').checked = true;
  for (const parte of partesVisibles) {
    const radio = form.querySelector('input[name="' + parte.clave + '"][value="' + modelo.base[parte.clave] + '"]');
    if (radio) radio.checked = true;
  }
  dibujarForma(clave);
  actualizar();
}

function actualizarFoto(clave, modelo) {
  const imagen = $("foto-modelo");
  imagen.src = "img/" + clave + ".jpg";
  imagen.alt = "Foto del catálogo: " + modelo.nombre;
}

function verFoto(si) {
  $("zapa").classList.toggle("oculto", si);
  $("foto-modelo").hidden = !si;
  $("tab-foto").setAttribute("aria-pressed", si);
  $("tab-diseno").setAttribute("aria-pressed", !si);
}

/* ---------- Arranque ---------- */
async function arrancar() {
  const [listaOpciones, catalogo, colores] = await Promise.all([
    apiSpeake.pedir("/catalogo/opciones"),
    apiSpeake.pedir("/modelos"),
    apiSpeake.pedir("/colores"),
  ]);
  opciones = listaOpciones;
  partesVisibles = [...opciones.partes, PARTE_ACENTO];
  modelos = Object.fromEntries(
    catalogo.modelos.map((modelo) => {
      const primero = (colores.colores[modelo.codigo] || [])[0] || {};
      return [modelo.codigo, {
        nombre: modelo.nombre,
        cat: modelo.categoria.toUpperCase(),
        base: {
          cuerpo: primero.cuerpo || "Negro",
          franja: primero.franja || "Negro",
          puntera: primero.puntera || "Negro",
          talon: primero.talon || "Negro",
          suela: primero.suela || "Blanco",
          cordones: primero.cordones || "Negro",
          acento: primero.acento || "Azul eléctrico",
        },
      }];
    })
  );

  construirModelos();
  construirPartes();

  const solicitado = new URLSearchParams(location.search).get("modelo");
  aplicarModelo(modelos[solicitado] ? solicitado : Object.keys(modelos)[0]);

  form.addEventListener("change", (evento) => {
    if (evento.target.name === "modelo") aplicarModelo(evento.target.value);
    else actualizar();
  });
  form.addEventListener("input", actualizar);
  $("reset").addEventListener("click", () => aplicarModelo(valor("modelo")));
}

$("tab-diseno").addEventListener("click", () => verFoto(false));
$("tab-foto").addEventListener("click", () => verFoto(true));

arrancar().catch((error) => {
  $("resumen").textContent = error.message;
  $("precio-nota").textContent = "Sin conexión con el servidor";
});
