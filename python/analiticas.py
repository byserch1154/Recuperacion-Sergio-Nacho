# funciones que sacan los dataframes del análisis

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

import config


def fecha_corte(lineas):
    return lineas["fecha"].max()


# filtros

def filtrar(lineas, filtros):
    df = lineas
    if filtros.get("desde"):
        df = df[df["fecha"] >= pd.Timestamp(filtros["desde"])]
    if filtros.get("hasta"):
        df = df[df["fecha"] <= pd.Timestamp(filtros["hasta"])]
    if filtros.get("modelo"):
        df = df[df["modelo"] == filtros["modelo"]]
    if filtros.get("talla"):
        df = df[df["talla"] == int(filtros["talla"])]
    if filtros.get("tipo"):
        df = df[df["tipo"] == filtros["tipo"]]
    if filtros.get("estado"):
        df = df[df["estado"] == filtros["estado"]]
    return df.copy()


# variables nuevas por línea

def variables_linea(lineas):
    df = lineas.copy()
    corte = fecha_corte(df)
    df["anio"] = df["fecha"].dt.year
    df["mes"] = df["fecha"].dt.to_period("M").astype(str)
    df["trimestre"] = df["fecha"].dt.quarter
    df["dia_semana"] = df["fecha"].dt.day_name()
    df["antiguedad_dias"] = (corte - df["fecha"]).dt.days
    return df


# 01 pedidos únicos

def pedidos_unicos(lineas):
    g = lineas.groupby("id_pedido")
    df = g[["fecha", "id_cliente", "cliente", "estado", "tipo"]].first()
    df["pares"] = g["cantidad"].sum()
    df["importe"] = g["importe_linea"].sum()
    df["num_lineas"] = g["id_linea"].count()
    df["num_modelos"] = g["id_modelo"].nunique()
    df = df.reset_index()
    df["es_venta"] = df["estado"].isin(config.ESTADOS_VENTA)
    df["precio_medio_par"] = (df["importe"] / df["pares"]).round(2)
    return df


# 02 ventas por mes

def ventas_por_mes(pedidos):
    ventas = pedidos[pedidos["es_venta"]].copy()
    if ventas.empty:
        return pd.DataFrame(columns=["mes", "ingresos", "pares", "pedidos", "ticket"])
    ventas["mes"] = ventas["fecha"].dt.to_period("M")
    g = ventas.groupby("mes")
    df = pd.DataFrame()
    df["ingresos"] = g["importe"].sum()
    df["pares"] = g["pares"].sum()
    df["pedidos"] = g["id_pedido"].nunique()
    todos = pd.period_range(df.index.min(), pedidos["fecha"].max().to_period("M"), freq="M")
    df = df.reindex(todos, fill_value=0)
    df["ticket"] = (df["ingresos"] / df["pedidos"]).round(2)
    df["variacion_pct"] = (df["ingresos"].pct_change() * 100).round(1)
    df.loc[df["ingresos"].shift(1) == 0, "variacion_pct"] = np.nan
    df["media_3_meses_previos"] = df["ingresos"].shift(1).rolling(3).mean().round(2)
    df.index = df.index.astype(str)
    df = df.reset_index().rename(columns={"index": "mes"})
    return df


# 03 modelos ABC

def clase_abc(antes):
    if antes < config.LIMITE_A * 100:
        return "A"
    if antes < config.LIMITE_B * 100:
        return "B"
    return "C"


def modelos_abc(lineas):
    ventas = lineas[lineas["es_venta"]]
    g = ventas.groupby("modelo")
    df = pd.DataFrame()
    df["ingresos"] = g["importe_linea"].sum()
    df["pares"] = g["cantidad"].sum()
    df = df.sort_values("ingresos", ascending=False).reset_index()
    total = df["ingresos"].sum()
    df["peso_pct"] = (df["ingresos"] / total * 100).round(1)
    df["acumulado_pct"] = df["peso_pct"].cumsum().round(1)
    antes = df["acumulado_pct"] - df["peso_pct"]
    df["clase"] = antes.apply(clase_abc)
    df["ranking_pares"] = df["pares"].rank(ascending=False, method="min").astype(int)
    return df


# 04 matriz modelo por talla

def matriz_modelo_talla(lineas, proporcion=False):
    ventas = lineas[lineas["es_venta"]]
    df = ventas.pivot_table(index="modelo", columns="talla", values="cantidad", aggfunc="sum", fill_value=0)
    if proporcion:
        df = df.div(df.sum(axis=1), axis=0).round(3)
    return df


def matriz_modelo_mes(lineas):
    ventas = lineas[lineas["es_venta"]].copy()
    ventas["mes"] = ventas["fecha"].dt.to_period("M").astype(str)
    df = ventas.pivot_table(index="modelo", columns="mes", values="cantidad", aggfunc="sum", fill_value=0)
    return df


# 05 custom y estandar

def custom_vs_estandar(pedidos):
    pedidos = pedidos.copy()
    pedidos["es_cancelado"] = pedidos["estado"] == "cancelado"
    g = pedidos.groupby("tipo")
    df = pd.DataFrame()
    df["pedidos"] = g["id_pedido"].nunique()
    df["cancelados"] = g["es_cancelado"].sum()
    df["tasa_cancelacion_pct"] = (df["cancelados"] / df["pedidos"] * 100).round(1)
    v = pedidos[pedidos["es_venta"]].groupby("tipo")
    df["pedidos_venta"] = v["id_pedido"].nunique()
    df["pares"] = v["pares"].sum()
    df["ingresos"] = v["importe"].sum()
    df = df.fillna(0)
    df["ticket"] = (df["ingresos"] / df["pedidos_venta"]).round(2)
    df["cuota_ingresos_pct"] = (df["ingresos"] / df["ingresos"].sum() * 100).round(1)
    return df.reset_index()


# 06 clientes RFM

def segmento(fila, freq_media, gasto_medio):
    if fila["frecuencia"] == 0:
        return "Sin compras válidas"
    if fila["frecuencia"] >= freq_media and fila["monetario"] >= gasto_medio and fila["recencia"] <= config.RFM_DIAS_RIESGO:
        return "Mejores"
    if fila["recencia"] > config.RFM_DIAS_RIESGO:
        return "En riesgo"
    if fila["recencia"] <= config.RFM_DIAS_RECIENTE:
        return "Recientes"
    return "Ocasionales"


def nivel_gasto(gasto, tercio1, tercio2):
    if gasto <= tercio1:
        return "bajo"
    if gasto <= tercio2:
        return "medio"
    return "alto"


def clientes_rfm(pedidos, clientes):
    corte = pedidos["fecha"].max()
    ventas = pedidos[pedidos["es_venta"]].sort_values("fecha").copy()
    ventas["es_custom"] = ventas["tipo"] == "custom"
    ventas["dias_entre_compras"] = ventas.groupby("id_cliente")["fecha"].diff().dt.days
    g = ventas.groupby("id_cliente")
    r = pd.DataFrame()
    r["ultima_compra"] = g["fecha"].max()
    r["frecuencia"] = g["id_pedido"].nunique()
    r["monetario"] = g["importe"].sum()
    r["pedidos_custom"] = g["es_custom"].sum()
    r["intervalo_entre_compras"] = g["dias_entre_compras"].mean()
    df = clientes[["id_cliente", "nombre", "tipo"]].merge(r.reset_index(), on="id_cliente", how="left")
    df["frecuencia"] = df["frecuencia"].fillna(0).astype(int)
    df["monetario"] = df["monetario"].fillna(0).astype(float)
    df["pedidos_custom"] = df["pedidos_custom"].fillna(0).astype(float)
    df["recencia"] = (corte - df["ultima_compra"]).dt.days
    df["porcentaje_custom"] = (df["pedidos_custom"] / df["frecuencia"] * 100).round(1)
    compran = df[df["frecuencia"] > 0]
    freq_media = compran["frecuencia"].median()
    gasto_medio = compran["monetario"].median()
    df["segmento"] = df.apply(segmento, axis=1, args=(freq_media, gasto_medio))
    tercio1 = df["monetario"].quantile(1 / 3)
    tercio2 = df["monetario"].quantile(2 / 3)
    df["nivel_gasto"] = df["monetario"].apply(nivel_gasto, args=(tercio1, tercio2))
    return df


def kmeans_clientes(rfm):
    datos = rfm[rfm["frecuencia"] > 0]
    if len(datos) < 6:
        return None, f"Solo hay {len(datos)} clientes con compras y no se puede agrupar de forma defendible"
    x = StandardScaler().fit_transform(datos[["recencia", "frecuencia", "monetario"]])
    pruebas = []
    for k in [2, 3, 4, 5]:
        if k < len(datos):
            modelo = KMeans(n_clusters=k, random_state=config.SEMILLA, n_init=10).fit(x)
            pruebas.append({"k": k, "silhouette": round(silhouette_score(x, modelo.labels_), 3)})
    tabla_k = pd.DataFrame(pruebas)
    mejor = int(tabla_k.loc[tabla_k["silhouette"].idxmax(), "k"])
    modelo = KMeans(n_clusters=mejor, random_state=config.SEMILLA, n_init=10).fit(x)
    datos = datos.copy()
    datos["cluster"] = modelo.labels_
    g = datos.groupby("cluster")
    resumen = pd.DataFrame()
    resumen["clientes"] = g["id_cliente"].count()
    resumen["recencia"] = g["recencia"].mean().round(1)
    resumen["frecuencia"] = g["frecuencia"].mean().round(1)
    resumen["monetario"] = g["monetario"].mean().round(1)
    gasto_medio = datos["monetario"].mean()
    dias_medio = datos["recencia"].mean()
    nombres = []
    for i in range(len(resumen)):
        fila = resumen.iloc[i]
        if fila["monetario"] >= gasto_medio:
            nombre = "Gastan mucho"
        else:
            nombre = "Gastan poco"
        if fila["recencia"] <= dias_medio:
            nombre += " y compran hace poco"
        else:
            nombre += " y hace tiempo que no compran"
        nombres.append(nombre)
    resumen["nombre"] = nombres
    return {"pruebas_k": tabla_k, "k": mejor, "clientes": datos, "resumen": resumen.reset_index()}, ""


# 07 cohortes

def cohortes(pedidos):
    ventas = pedidos[pedidos["es_venta"]].copy()
    if ventas.empty:
        return pd.DataFrame()
    ventas["mes_num"] = ventas["fecha"].dt.year * 12 + ventas["fecha"].dt.month
    ventas["primer_mes"] = ventas.groupby("id_cliente")["mes_num"].transform("min")
    ventas["edad"] = ventas["mes_num"] - ventas["primer_mes"]
    ventas["cohorte"] = ventas.groupby("id_cliente")["fecha"].transform("min").dt.to_period("M")
    df = ventas.pivot_table(index="cohorte", columns="edad", values="id_cliente", aggfunc="nunique", fill_value=0)
    retencion = df.div(df[0], axis=0).round(2)
    retencion.index = retencion.index.astype(str)
    return retencion


# 08 stock y cobertura

def stock_cobertura(lineas, stock, modelos):
    corte = fecha_corte(lineas)
    recientes = lineas[lineas["es_venta"] & (lineas["fecha"] > corte - pd.Timedelta(days=config.DIAS_DEMANDA))]
    demanda = recientes.groupby(["id_modelo", "talla"])["cantidad"].sum().rename("pares_28_dias").reset_index()
    df = stock.merge(demanda, on=["id_modelo", "talla"], how="left")
    df["pares_28_dias"] = df["pares_28_dias"].fillna(0)
    df = df.merge(modelos[["id_modelo", "modelo"]], on="id_modelo", how="left")
    cobertura = []
    for i in df.index:
        if df.at[i, "pares_28_dias"] > 0:
            semanas = df.at[i, "stock_disponible"] / (df.at[i, "pares_28_dias"] / 4)
            cobertura.append(str(round(semanas, 1)))
        else:
            cobertura.append("N/D")
    df["cobertura_semanas"] = cobertura
    df["alerta_stock"] = df["stock_disponible"] < config.UMBRAL_STOCK
    columnas = ["modelo", "talla", "stock_disponible", "pares_28_dias", "cobertura_semanas", "alerta_stock"]
    return df[columnas]


# 09 calidad

def calidad(resultado):
    return resultado["calidad"].copy()


# 10 anomalías con IQR

def anomalias(pedidos):
    ventas = pedidos[pedidos["es_venta"]].copy()
    if len(ventas) < 4:
        ventas["atipico"] = False
        return ventas
    q1 = ventas["importe"].quantile(0.25)
    q3 = ventas["importe"].quantile(0.75)
    iqr = q3 - q1
    ventas["limite_inferior"] = q1 - 1.5 * iqr
    ventas["limite_superior"] = q3 + 1.5 * iqr
    ventas["atipico"] = (ventas["importe"] < ventas["limite_inferior"]) | (ventas["importe"] > ventas["limite_superior"])
    columnas = ["id_pedido", "fecha", "cliente", "tipo", "pares", "importe", "limite_superior", "atipico"]
    return ventas[columnas]

# estadísticos descriptivos

def estadisticos(pedidos):
    ventas = pedidos[pedidos["es_venta"]]
    grupos = [("todos", ventas),
              ("custom", ventas[ventas["tipo"] == "custom"]),
              ("estandar", ventas[ventas["tipo"] == "estandar"])]
    filas = []
    for grupo, df in grupos:
        for variable in ["importe", "pares"]:
            datos = df[variable]
            if datos.empty:
                continue
            q1 = datos.quantile(0.25)
            q3 = datos.quantile(0.75)
            moda = None
            if datos.duplicated().any():
                moda = datos.mode().iloc[0]
            desviacion = None
            if len(datos) > 1:
                desviacion = round(datos.std(), 2)
            filas.append({"grupo": grupo, "variable": variable, "pedidos": len(datos),
                          "media": round(datos.mean(), 2), "mediana": round(datos.median(), 2),
                          "moda": moda, "desviacion": desviacion,
                          "minimo": datos.min(), "p25": round(q1, 2), "p75": round(q3, 2),
                          "maximo": datos.max(), "iqr": round(q3 - q1, 2)})
    return pd.DataFrame(filas)


# 11 margen

def margen():
    df = pd.DataFrame([{"estado": "NO CALCULABLE",
                        "motivo": "No hay coste unitario en los CSV y el margen no se calcula con el precio de venta"}])
    return df


# 12 comparar con sql

def reconciliacion(lineas, pedidos, sql):
    ventas = lineas[lineas["es_venta"]]
    calculado = {
        "pedidos_venta": int(pedidos["es_venta"].sum()),
        "lineas_venta": len(ventas),
        "pares_venta": int(ventas["cantidad"].sum()),
        "ingresos_venta": round(float(ventas["importe_linea"].sum()), 2),
    }
    filas = []
    for metrica, valor in calculado.items():
        if sql is not None and metrica in sql.columns:
            valor_sql = float(sql.iloc[0][metrica])
            coincide = abs(valor_sql - valor) < 0.01
        else:
            valor_sql = None
            coincide = False
        filas.append({"metrica": metrica, "sql": valor_sql, "pandas": valor, "coincide": coincide})
    return pd.DataFrame(filas)


# demanda por modelo y mes

def demanda_modelo_mes(lineas):
    ventas = lineas[lineas["es_venta"]].copy()
    ventas["mes"] = ventas["fecha"].dt.to_period("M")
    df = ventas.groupby(["modelo", "mes"])["cantidad"].sum().rename("unidades").reset_index()
    df = df.sort_values(["modelo", "mes"])
    df["demanda_mes_anterior"] = df.groupby("modelo")["unidades"].shift(1)
    df["media_3_meses_previos"] = np.nan
    for modelo in df["modelo"].unique():
        filas = df["modelo"] == modelo
        anteriores = df.loc[filas, "unidades"].shift(1)
        df.loc[filas, "media_3_meses_previos"] = anteriores.rolling(3).mean()
    df["mes"] = df["mes"].astype(str)
    return df


def talla_mas_pedida(lineas):
    ventas = lineas[lineas["es_venta"]]
    df = ventas.groupby(["modelo", "talla"])["cantidad"].sum().reset_index()
    df = df.sort_values("cantidad", ascending=False).drop_duplicates("modelo")
    return df.rename(columns={"talla": "talla_mas_pedida", "cantidad": "pares"})


# KPIs

def pct(a, b):
    if b == 0:
        return None
    return round(a / b * 100, 1)


def kpis(lineas, pedidos):
    ventas_p = pedidos[pedidos["es_venta"]]
    ventas_l = lineas[lineas["es_venta"]]
    n_ventas = len(ventas_p)
    ingresos = float(ventas_l["importe_linea"].sum())
    pares = int(ventas_l["cantidad"].sum())
    custom_p = ventas_p[ventas_p["tipo"] == "custom"]

    abc = modelos_abc(lineas)
    top20 = max(1, round(len(abc) * 0.2))
    meses = ventas_por_mes(pedidos)
    variacion = meses["variacion_pct"].iloc[-1] if len(meses) > 1 else None
    por_talla = ventas_l.groupby("talla")["cantidad"].sum()
    por_cliente = ventas_p.groupby("cliente")["importe"].sum()

    filas = [
        ("Pedidos totales", len(pedidos), "pedidos únicos de cualquier estado"),
        ("Pedidos pendientes", int((pedidos["estado"] == "pendiente").sum()), "estado pendiente"),
        ("Pedidos confirmados", int((pedidos["estado"] == "confirmado").sum()), "estado confirmado"),
        ("Pedidos entregados", int((pedidos["estado"] == "entregado").sum()), "estado entregado"),
        ("Pedidos cancelados", int((pedidos["estado"] == "cancelado").sum()), "estado cancelado"),
        ("Pedidos de venta", n_ventas, "confirmados + entregados"),
        ("Pares vendidos", pares, "suma de cantidad de las líneas de venta"),
        ("Ingresos (€)", round(ingresos, 2), "suma de cantidad x precio de las líneas de venta"),
        ("Ticket medio (€)", round(ingresos / n_ventas, 2) if n_ventas else None, "ingresos / pedidos de venta"),
        ("Pares por pedido", round(pares / n_ventas, 1) if n_ventas else None, "pares / pedidos de venta"),
        ("% pedidos custom", pct(len(custom_p), n_ventas), "pedidos custom / pedidos de venta"),
        ("% pares custom", pct(custom_p["pares"].sum(), pares), "pares custom / pares vendidos"),
        ("% ingresos custom", pct(custom_p["importe"].sum(), ingresos), "ingresos custom / ingresos"),
        ("Modelo más vendido", abc.sort_values("pares", ascending=False)["modelo"].iloc[0] if len(abc) else None, "más pares"),
        ("Talla más vendida", int(por_talla.idxmax()) if len(por_talla) else None, "más pares"),
        ("Mejor cliente", por_cliente.idxmax() if len(por_cliente) else None, "más ingresos"),
        ("Variación último mes %", variacion, "ingresos del último mes frente al anterior"),
        ("Pareto 20% modelos %", round(abc["peso_pct"].head(top20).sum(), 1) if len(abc) else None,
         "parte de los ingresos del 20% de modelos que más venden"),
    ]
    return pd.DataFrame(filas, columns=["indicador", "valor", "formula"])


# calcula todo con los mismos filtros

def calcular_todo(resultado, filtros=None):
    if filtros is None:
        filtros = {}
    t = resultado["tablas"]
    lineas = filtrar(variables_linea(resultado["lineas"]), filtros)
    if lineas.empty:
        return {"vacio": True, "lineas": lineas}
    pedidos = pedidos_unicos(lineas)
    rfm = clientes_rfm(pedidos, t["clientes"])
    return {
        "vacio": False,
        "lineas": lineas,
        "pedidos_unicos": pedidos,
        "kpis": kpis(lineas, pedidos),
        "ventas_por_mes": ventas_por_mes(pedidos),
        "modelos_abc": modelos_abc(lineas),
        "matriz_modelo_talla": matriz_modelo_talla(lineas),
        "proporcion_talla": matriz_modelo_talla(lineas, proporcion=True),
        "matriz_modelo_mes": matriz_modelo_mes(lineas),
        "custom_vs_estandar": custom_vs_estandar(pedidos),
        "clientes_rfm": rfm,
        "cohortes": cohortes(pedidos),
        "stock_cobertura": stock_cobertura(lineas, t["stock"], t["modelos"]),
        "calidad": calidad(resultado),
        "anomalias": anomalias(pedidos),
        "estadisticos": estadisticos(pedidos),
        "margen": margen(),
        "reconciliacion": reconciliacion(lineas, pedidos, resultado["reconciliacion_sql"]),
        "demanda_modelo_mes": demanda_modelo_mes(lineas),
        "talla_mas_pedida": talla_mas_pedida(lineas),
    }
