# dashboard
# py -m streamlit run app_dashboard.py

from datetime import datetime

import matplotlib.pyplot as plt
import pandas as pd
import streamlit as st

import analiticas
import config
import graficos
import pipeline

st.set_page_config(page_title="Sneaker Factory", layout="wide")

# estilos
st.markdown("""
<style>
[data-testid="stMetric"] {background-color: #f2f2f2; border-radius: 10px; padding: 10px;}
</style>
""", unsafe_allow_html=True)


# filtros

FILTROS_INICIALES = {"desde": None, "hasta": None, "modelo": "Todos", "talla": "Todas", "tipo": "Todos", "estado": "Todos"}


def restablecer():
    for clave, valor in FILTROS_INICIALES.items():
        st.session_state[clave] = valor


with st.sidebar:
    modo = st.radio("Datos", ["REAL - Acceso a Datos", "SINTÉTICO - laboratorio"], key="modo")
    origen = "REAL" if modo.startswith("REAL") else "SINTETICO"
    carpeta = config.ENTRADA_REAL if origen == "REAL" else config.ENTRADA_SINTETICA

    try:
        modelos = sorted(pd.read_csv(carpeta / "modelos.csv")["modelo"].dropna().unique())
    except Exception:
        modelos = []

    st.header("Filtros")
    st.date_input("Desde", value=None, key="desde")
    st.date_input("Hasta", value=None, key="hasta")
    st.selectbox("Modelo", ["Todos"] + list(modelos), key="modelo")
    st.selectbox("Talla", ["Todas"] + list(range(config.TALLA_MIN, config.TALLA_MAX + 1)), key="talla")
    st.selectbox("Tipo de pedido", ["Todos"] + config.TIPOS, key="tipo")
    st.selectbox("Estado", ["Todos"] + config.ESTADOS, key="estado")
    st.button("Restablecer filtros", on_click=restablecer)
    st.button("Actualizar ahora")

ss = st.session_state
filtros = {
    "desde": ss.desde,
    "hasta": ss.hasta,
    "modelo": None if ss.modelo == "Todos" else ss.modelo,
    "talla": None if ss.talla == "Todas" else ss.talla,
    "tipo": None if ss.tipo == "Todos" else ss.tipo,
    "estado": None if ss.estado == "Todos" else ss.estado,
}

st.title("Sneaker Factory")
if origen == "REAL":
    st.success(f"Origen: Acceso a Datos - REAL ({carpeta.name})")
else:
    st.warning("Origen: DATOS SINTÉTICOS. No son ventas reales, solo sirven para el laboratorio.")


def firma(carpeta):
    datos = []
    for f in sorted(carpeta.glob("*.csv")):
        datos.append([f.name, f.stat().st_size, f.stat().st_mtime])
    return datos


def dibujar(fig):
    st.pyplot(fig)
    plt.close(fig)


def descargar(df, nombre, quitar=()):
    datos = df.copy()
    for c in quitar:
        if c in datos.columns:
            datos = datos.drop(columns=c)
    datos["origen"] = origen
    datos["ejecucion"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    usados = {k: v for k, v in filtros.items() if v}
    datos["filtros"] = str(usados) if usados else "ninguno"
    st.download_button(f"Descargar {nombre}.csv", datos.to_csv(index=False).encode("utf-8"),
                       f"{nombre}_{origen.lower()}.csv", "text/csv", key=f"des_{nombre}")


# se recalcula cada 60 segundos

@st.fragment(run_every=config.REFRESCO)
def panel():
    comprobacion = datetime.now()
    clave = f"ultimo_valido_{origen}"
    huella = firma(carpeta)
    res = pipeline.procesar(carpeta, origen)

    if res["valido"]:
        estado = "sin cambios" if ss.get(f"firma_{origen}") == huella else "correcto"
        ss[f"firma_{origen}"] = huella
        ss[clave] = res
        usado = res
    else:
        estado = "error de carga" if "calidad" not in res else "datos inválidos"
        usado = ss.get(clave)

    pipeline.escribir_log(f"dashboard {origen} | {estado} | filtros {filtros}")

    c = st.columns(5)
    c[0].metric("Última comprobación", f"{comprobacion:%H:%M:%S}")
    c[1].metric("Última actualización válida", f"{usado['fecha_proceso']:%H:%M:%S}" if usado else "nunca")
    c[2].metric("Filas válidas", usado["filas_validas"] if usado else 0)
    c[3].metric("Tiempo de proceso", f"{res.get('duracion', 0)} s")
    c[4].metric("Estado", estado)

    if not res["valido"]:
        st.error(f"Los datos nuevos no valen: {res['error']}")
        if res["incidencias"] is not None and len(res["incidencias"]):
            st.dataframe(res["incidencias"])
        if not usado:
            return
        st.warning(f"DESACTUALIZADO: se enseña el último resultado válido, del {usado['fecha_proceso']:%Y-%m-%d %H:%M:%S}")

    t = analiticas.calcular_todo(usado, filtros)
    if t["vacio"]:
        st.info("No hay datos con estos filtros")
        return

    pestanas = st.tabs(["Dirección", "Producto y ventas", "Clientes", "Almacén", "Calidad y auditoría"])

    with pestanas[0]:
        k = t["kpis"].set_index("indicador")["valor"]
        meses = t["ventas_por_mes"]
        delta = None
        if len(meses) > 1:
            delta = f"{meses['ingresos'].iloc[-1] - meses['ingresos'].iloc[-2]:.2f} € frente al mes anterior"
        c = st.columns(4)
        c[0].metric("Ingresos de venta", f"{k['Ingresos (€)']} €", delta)
        c[1].metric("Pares vendidos", k["Pares vendidos"])
        c[2].metric("Pedidos de venta", k["Pedidos de venta"])
        c[3].metric("Ticket medio", f"{k['Ticket medio (€)']} €")
        st.caption("Venta = pedidos confirmados y entregados. Con filtros, cada indicador se calcula solo con lo filtrado.")
        dibujar(graficos.serie_mensual(meses, origen))
        with st.expander("Ver datos del gráfico"):
            st.dataframe(meses)
        st.dataframe(t["kpis"].astype({"valor": str}))
        descargar(t["kpis"], "kpis")

    with pestanas[1]:
        abc = t["modelos_abc"]
        dibujar(graficos.pareto(abc, origen))
        st.dataframe(abc)
        descargar(abc, "modelos_abc")
        dibujar(graficos.ranking_modelos(abc, origen))
        dibujar(graficos.mapa_calor_talla(t["matriz_modelo_talla"], origen))
        with st.expander("Ver datos del mapa de calor"):
            st.dataframe(t["matriz_modelo_talla"])
            st.write("Proporción de cada talla dentro del modelo")
            st.dataframe(t["proporcion_talla"])
        dibujar(graficos.comparativa_custom(t["custom_vs_estandar"], origen))
        dibujar(graficos.boxplot_tipo(t["pedidos_unicos"], origen))
        st.dataframe(t["custom_vs_estandar"])
        descargar(t["pedidos_unicos"], "pedidos_unicos", quitar=["cliente"])

    with pestanas[2]:
        rfm = t["clientes_rfm"]
        st.write(f"Segmentos RFM con fecha de referencia {analiticas.fecha_corte(t['lineas']).date()}")
        st.dataframe(rfm)
        descargar(rfm, "clientes_rfm", quitar=["nombre"])
        dibujar(graficos.dispersion_clientes(rfm, origen))
        dibujar(graficos.histograma_importe(t["pedidos_unicos"], origen))
        st.subheader("Cohortes")
        if len(rfm[rfm["frecuencia"] > 0]) < 10:
            st.info("Hay menos de 10 clientes con compras y las cohortes no sirven para sacar conclusiones")
        st.dataframe(t["cohortes"])
        st.subheader("KMeans")
        km, aviso = analiticas.kmeans_clientes(rfm)
        if km is None:
            st.info(aviso + ". Se puede ver con el modo SINTÉTICO.")
        else:
            st.write(f"Mejor k = {km['k']} según silhouette")
            st.dataframe(km["pruebas_k"])
            st.dataframe(km["resumen"])
            st.caption("Un grupo de KMeans es un resultado matemático, no una categoría comercial.")

    with pestanas[3]:
        stock = t["stock_cobertura"]
        st.caption(f"El stock es una foto de un día, no un histórico. Demanda de los últimos {config.DIAS_DEMANDA} días. "
                   f"Alerta por debajo de {config.UMBRAL_STOCK} pares.")
        alertas = stock[stock["alerta_stock"]]
        st.metric("Tallas en alerta", len(alertas))
        st.bar_chart(alertas.assign(variante=alertas["modelo"] + " " + alertas["talla"].astype(str))
                     .set_index("variante")["stock_disponible"])
        st.dataframe(stock)
        descargar(stock, "stock_cobertura")

    with pestanas[4]:
        st.dataframe(t["calidad"])
        st.write("Incidencias")
        st.dataframe(usado["incidencias"])
        st.write("Reconciliación con las consultas SQL de Acceso a Datos")
        st.dataframe(t["reconciliacion"])
        st.write("Pedidos atípicos (regla IQR)")
        st.dataframe(t["anomalias"])
        st.write("Margen")
        st.dataframe(t["margen"])
        st.write("Ficheros leídos")
        st.dataframe(usado["manifiesto"])
        descargar(t["ventas_por_mes"], "ventas_por_mes")


panel()
