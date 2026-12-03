/* Ficha de producto. Los textos y las fotos son de la web; el precio y los
   colores de catálogo vienen de la API. */
const MODELOS = {
  court: {
    nombre: "SPEAKE COURT",
    categoria: "URBANO",
    descripcion:
      "Una silueta urbana de líneas limpias, inspirada en las zapatillas clásicas de cancha y reinterpretada con identidad SPEAKE.",
    foto: "img/court.jpg",
    personalizable: true,
  },
  pulse: {
    nombre: "SPEAKE PULSE",
    categoria: "DEPORTIVO",
    descripcion:
      "Malla técnica, líneas dinámicas y una suela de carácter deportivo. Un modelo pensado para una estética urbana y futurista.",
    foto: "img/pulse.jpg",
    personalizable: true,
  },
  high: {
    nombre: "SPEAKE HIGH",
    categoria: "BALONCESTO",
    descripcion: "Una zapatilla de caña alta con paneles contrastados y carácter de baloncesto.",
    foto: "img/high.jpg",
    personalizable: true,
  },
  retro: {
    nombre: "SPEAKE RETRO",
    categoria: "RETRO",
    descripcion: "Capas de inspiración running, malla y tonos clásicos con un acabado contemporáneo.",
    foto: "img/retro.jpg",
    personalizable: true,
  },
  street: {
    nombre: "SPEAKE STREET",
    categoria: "URBANO",
    descripcion: "Suela ancha y silueta robusta para un look streetwear.",
    foto: "img/street.jpg",
    personalizable: true,
  },
  aero: {
    nombre: "SPEAKE AERO",
    categoria: "RUNNING",
    descripcion: "Un diseño ligero con malla transpirable y líneas aerodinámicas.",
    foto: "img/aero.jpg",
    personalizable: true,
  },
};

const clave = new URLSearchParams(location.search).get("modelo") || "court";
const modelo = MODELOS[clave] || MODELOS.court;

document.title = modelo.nombre + " | SPEAKE";
document.getElementById("nombre").textContent = modelo.nombre;
document.getElementById("categoria").textContent = modelo.categoria;
document.getElementById("descripcion").textContent = modelo.descripcion;
document.getElementById("placeholder-producto").textContent = modelo.nombre.replace("SPEAKE ", "");

const foto = document.getElementById("foto-producto");
foto.src = modelo.foto;
foto.alt = modelo.nombre;

document.getElementById("boton-personalizar").href =
  "personaliza.html?modelo=" + (modelo.personalizable ? clave : "court");
document.getElementById("boton-personalizar").hidden = !modelo.personalizable;

const comprar = document.getElementById("boton-comprar");
comprar.href = "contacto.html?modelo=" + clave;

function elegirColor(color) {
  document.getElementById("color-nombre").textContent = "· " + color.nombre;
  document.querySelectorAll("#colores button").forEach((boton) => {
    boton.setAttribute("aria-checked", boton.dataset.codigo === color.codigo);
  });
  // Cada combinación tiene su foto (img/colores/<codigo>.jpg)
  foto.src = "img/colores/" + color.codigo + ".jpg";
  foto.alt = modelo.nombre + " en " + color.nombre;
  comprar.href = "contacto.html?modelo=" + clave + "&color=" + encodeURIComponent(color.codigo);
}

function muestra(color) {
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "color-op";
  boton.dataset.codigo = color.codigo;
  boton.setAttribute("role", "radio");
  boton.setAttribute("aria-label", color.nombre);
  boton.title = color.nombre;
  for (const parte of ["cuerpo", "franja", "acento"]) {
    const punto = document.createElement("span");
    punto.className = "color-punto";
    punto.dataset.color = color[parte];
    boton.appendChild(punto);
  }
  return boton;
}

/* ---------- Precio y colores desde la API ---------- */
async function cargarDatos() {
  const catalogo = await apiSpeake.pedir("/modelos");
  const encontrado = catalogo.modelos.find((item) => item.codigo === clave);
  if (encontrado) {
    document.getElementById("precio").textContent =
      Number(encontrado.precio_base).toLocaleString("es-ES") + " €*";
  }

  const colores = (await apiSpeake.pedir("/colores")).colores || {};
  const lista = colores[clave] || [];
  if (!lista.length) return;
  const contenedor = document.getElementById("colores");
  for (const color of lista) {
    const boton = muestra(color);
    boton.addEventListener("click", () => elegirColor(color));
    contenedor.appendChild(boton);
  }
  document.getElementById("bloque-colores").hidden = false;
  elegirColor(lista[0]);
}

cargarDatos().catch(() => {
  document.getElementById("precio").textContent = "—";
});
