# informes

from datetime import datetime


def tabla_md(df):
    texto = "|"
    for c in df.columns:
        texto += f" {c} |"
    texto += "\n|"
    for c in df.columns:
        texto += " --- |"
    for i in range(len(df)):
        texto += "\n|"
        for v in df.iloc[i]:
            texto += f" {v} |"
    return texto


def valor(kpis, nombre):
    fila = kpis[kpis["indicador"] == nombre]
    return fila["valor"].iloc[0] if len(fila) else None


def informe_tecnico(res, t, filtros, k_info):
    calidad = tabla_md(t["calidad"])
    rec = tabla_md(t["reconciliacion"])
    kpis = tabla_md(t["kpis"])
    lineas = [
        f"# Informe técnico ({res['origen']})",
        "",
        f"Generado el {datetime.now():%Y-%m-%d %H:%M}. Datos de `{res['carpeta']}`. Filtros: {filtros or 'ninguno'}.",
        "",
        "## Método",
        "",
        "1. Se leen los cinco CSV sin modificarlos y se guarda un manifiesto con filas, columnas y tamaño.",
        "2. Se convierten los tipos y se pasan las 13 reglas de calidad. Lo bloqueante para la publicación, "
        "lo recuperable se quita y lo demás es una advertencia.",
        "3. Se unen líneas, pedidos, modelos y clientes y se comprueba que salen las mismas líneas que había, para que ningún pedido se cuente dos veces.",
        "4. Solo cuentan como venta los pedidos confirmados y entregados.",
        "",
        "## Calidad",
        "",
        calidad,
        "",
        "## Reconciliación con SQL",
        "",
        rec,
        "",
        "## Indicadores",
        "",
        kpis,
        "",
        "## Segmentación",
        "",
        k_info,
        "",
        "## Limitaciones",
        "",
        "- No hay costes en los CSV, así que no se calcula margen.",
        "- El stock es una foto de un día y no se puede tratar como histórico de existencias.",
        "- Con pocos clientes reales las cohortes y el KMeans no se pueden defender; se enseñan con datos sintéticos.",
        "- Que dos cosas pasen a la vez en los datos no quiere decir que una cause la otra.",
    ]
    return "\n".join(lineas)


def informe_ejecutivo(res, t):
    k = t["kpis"]
    abc = t["modelos_abc"]
    stock = t["stock_cobertura"]
    tipos = t["custom_vs_estandar"].set_index("tipo")
    clases_a = ", ".join(abc.loc[abc["clase"] == "A", "modelo"]) or "ninguno"
    alertas = stock[stock["alerta_stock"]]
    custom = tipos.loc["custom", "cuota_ingresos_pct"] if "custom" in tipos.index else 0
    riesgo = t["clientes_rfm"]
    en_riesgo = ", ".join(riesgo.loc[riesgo["segmento"] == "En riesgo", "nombre"]) or "ninguno"
    origen = res["origen"]

    decisiones = [
        ("Priorizar en fábrica los modelos de clase A", f"Modelos A: {clases_a}",
         "concentran la mayor parte de los ingresos", "tabla modelos ABC y gráfico de Pareto"),
        ("Reponer las tallas en alerta", f"{len(alertas)} combinaciones modelo y talla por debajo del umbral",
         "evitar quedarse sin stock", "tabla de stock y cobertura"),
        ("Cuidar el pedido personalizado", f"Los custom son el {custom}% de los ingresos",
         "es el negocio que más factura por pedido", "comparativa custom frente a estándar"),
        ("Contactar con los clientes en riesgo", f"En riesgo: {en_riesgo}",
         "llevan más de 60 días sin comprar", "segmentos RFM"),
        ("Revisar los pedidos pendientes", f"Pendientes: {valor(k, 'Pedidos pendientes')}",
         "todavía no son ventas y no descuentan stock", "indicadores de estado"),
    ]
    lineas = [f"# Informe ejecutivo ({origen})", "",
              f"Ingresos de venta: {valor(k, 'Ingresos (€)')} €. Pedidos de venta: {valor(k, 'Pedidos de venta')}. "
              f"Ticket medio: {valor(k, 'Ticket medio (€)')} €.", "",
              "| Prioridad | Decisión | Lo que se ve en los datos | Por qué | Dónde se ve | Origen |",
              "| --- | --- | --- | --- | --- | --- |"]
    prioridad = 1
    for d in decisiones:
        lineas.append(f"| {prioridad} | {d[0]} | {d[1]} | {d[2]} | {d[3]} | {origen} |")
        prioridad += 1
    lineas += ["", "Lo que se ve son datos. El por qué es una interpretación y no está demostrado. "
               "La decisión es una propuesta."]
    return "\n".join(lineas)
