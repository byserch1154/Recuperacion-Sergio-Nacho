# leer los csv comprobarlos y unirlos

import re
from datetime import datetime
from pathlib import Path

import pandas as pd

import config


class ErrorCarga(Exception):
    pass


# lectura

def leer_csv(carpeta, nombre):
    ruta = Path(carpeta) / f"{nombre}.csv"
    if not ruta.exists():
        raise ErrorCarga(f"No existe el fichero {ruta.name}")
    if ruta.stat().st_size == 0:
        raise ErrorCarga(f"El fichero {ruta.name} está vacío")
    df = pd.read_csv(ruta, dtype=str, encoding="utf-8")
    faltan = [c for c in config.COLUMNAS[nombre] if c not in df.columns]
    if faltan:
        raise ErrorCarga(f"A {ruta.name} le faltan las columnas {faltan}")
    return df


def manifiesto(carpeta, datos):
    filas = []
    for nombre, df in datos.items():
        ruta = Path(carpeta) / f"{nombre}.csv"
        filas.append({
            "fichero": ruta.name,
            "fecha_analisis": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "filas": len(df),
            "columnas": len(df.columns),
            "bytes": ruta.stat().st_size,
        })
    return pd.DataFrame(filas)


# tipos

def a_numero(serie):
    return pd.to_numeric(serie, errors="coerce")


def a_entero(serie):
    return pd.to_numeric(serie, errors="coerce").astype("Int64")


def a_fecha(serie):
    # solo el día AAAA-MM-DD
    return pd.to_datetime(serie.str[:10], format="%Y-%m-%d", errors="coerce")


def convertir_tipos(d):
    d["clientes"]["id_cliente"] = a_entero(d["clientes"]["id_cliente"])
    d["clientes"]["fecha_alta"] = a_fecha(d["clientes"]["fecha_alta"])

    d["modelos"]["id_modelo"] = a_entero(d["modelos"]["id_modelo"])
    d["modelos"]["precio_base"] = a_numero(d["modelos"]["precio_base"])

    p = d["pedidos"]
    p["id_pedido"] = a_entero(p["id_pedido"])
    p["id_cliente"] = a_entero(p["id_cliente"])
    p["fecha"] = a_fecha(p["fecha"])
    p["estado"] = p["estado"].str.strip().str.lower()
    p["tipo"] = p["tipo"].str.strip().str.lower()
    if "total" in p.columns:
        p["total"] = a_numero(p["total"])

    l = d["lineas_pedido"]
    for c in ["id_linea", "id_pedido", "id_modelo", "talla"]:
        l[c] = a_entero(l[c])
    l["cantidad"] = a_numero(l["cantidad"])
    l["precio_unitario"] = a_numero(l["precio_unitario"])
    if "personalizada" in l.columns:
        l["personalizada"] = l["personalizada"].str.lower().isin(["t", "true", "1"])
    else:
        l["personalizada"] = False

    s = d["stock"]
    s["id_modelo"] = a_entero(s["id_modelo"])
    s["talla"] = a_entero(s["talla"])
    s["stock_disponible"] = a_numero(s["stock_disponible"])
    if "fecha_corte" in s.columns:
        s["fecha_corte"] = a_fecha(s["fecha_corte"])
    return d


# las 13 reglas
# bloqueante no se publica nada
# recuperable se quita la fila
# advertencia solo se avisa

def apuntar(inc, tabla, registro, regla, gravedad, detalle):
    inc.append({"tabla": tabla, "registro": registro, "regla": regla, "gravedad": gravedad, "detalle": detalle})


def validar(d, inc):
    c, m, p, l, s = d["clientes"], d["modelos"], d["pedidos"], d["lineas_pedido"], d["stock"]
    quitar_pedidos = set()
    quitar_lineas = set()
    quitar_stock = set()

    # 02 ids duplicados
    for tabla, clave in [("clientes", "id_cliente"), ("modelos", "id_modelo"),
                         ("pedidos", "id_pedido"), ("lineas_pedido", "id_linea")]:
        df = d[tabla]
        for v in df.loc[df[clave].notna() & df[clave].duplicated(), clave]:
            apuntar(inc, tabla, f"{clave}={v}", "02 id duplicado", "bloqueante", "hay dos filas con el mismo id")

    # 03 claves huérfanas
    for tabla, df, clave, otra, col in [("lineas_pedido", l, "id_pedido", p, "id_pedido"),
                                        ("lineas_pedido", l, "id_modelo", m, "id_modelo"),
                                        ("pedidos", p, "id_cliente", c, "id_cliente"),
                                        ("stock", s, "id_modelo", m, "id_modelo")]:
        malas = df[df[clave].notna() & ~df[clave].isin(otra[col])]
        for i, fila in malas.iterrows():
            apuntar(inc, tabla, f"fila {i + 2}", "03 clave huérfana", "bloqueante", f"{clave}={fila[clave]} no existe")

    # 04 fecha nula o imposible
    hoy = pd.Timestamp.now()
    malas = p[p["fecha"].isna() | (p["fecha"] > hoy) | (p["fecha"].dt.year < 2000)]
    for i, fila in malas.iterrows():
        apuntar(inc, "pedidos", f"id_pedido={fila['id_pedido']}", "04 fecha nula o imposible", "bloqueante", "fecha no válida")

    # 05 cantidad no válida
    for i in l[l["cantidad"].isna() | (l["cantidad"] <= 0)].index:
        apuntar(inc, "lineas_pedido", f"id_linea={l.at[i, 'id_linea']}", "05 cantidad no válida", "recuperable", "se quita la línea")
        quitar_lineas.add(i)

    # 06 precio no válido
    for i in l[l["precio_unitario"].isna() | (l["precio_unitario"] < 0)].index:
        apuntar(inc, "lineas_pedido", f"id_linea={l.at[i, 'id_linea']}", "06 precio no válido", "recuperable", "se quita la línea")
        quitar_lineas.add(i)

    # 07 estado no válido
    for i in p[~p["estado"].isin(config.ESTADOS)].index:
        apuntar(inc, "pedidos", f"id_pedido={p.at[i, 'id_pedido']}", "07 estado no válido", "recuperable", "se quita el pedido y sus líneas")
        quitar_pedidos.add(p.at[i, "id_pedido"])

    # 08 talla no válida
    malas = l[l["talla"].isna() | (l["talla"] < config.TALLA_MIN) | (l["talla"] > config.TALLA_MAX)]
    for i in malas.index:
        apuntar(inc, "lineas_pedido", f"id_linea={l.at[i, 'id_linea']}", "08 talla no válida", "recuperable", "se quita la línea")
        quitar_lineas.add(i)

    # 09 sin cliente o sin modelo
    for i in p[p["id_cliente"].isna()].index:
        apuntar(inc, "pedidos", f"id_pedido={p.at[i, 'id_pedido']}", "09 sin cliente", "recuperable", "se quita el pedido y sus líneas")
        quitar_pedidos.add(p.at[i, "id_pedido"])
    for i in l[l["id_modelo"].isna() | l["id_pedido"].isna()].index:
        apuntar(inc, "lineas_pedido", f"id_linea={l.at[i, 'id_linea']}", "09 sin modelo o sin pedido", "recuperable", "se quita la línea")
        quitar_lineas.add(i)

    # 10 líneas repetidas
    clave = ["id_pedido", "id_modelo", "talla", "personalizada"]
    for i in l[l.duplicated(subset=clave, keep="first")].index:
        apuntar(inc, "lineas_pedido", f"id_linea={l.at[i, 'id_linea']}", "10 línea repetida", "advertencia", "se mantiene pero hay que revisarla")

    # 11 stock negativo o repetido
    for i in s[s["stock_disponible"].isna() | (s["stock_disponible"] < 0)].index:
        apuntar(inc, "stock", f"fila {i + 2}", "11 stock negativo", "recuperable", "se quita la fila")
        quitar_stock.add(i)
    for i in s[s.duplicated(subset=["id_modelo", "talla"], keep="first")].index:
        apuntar(inc, "stock", f"fila {i + 2}", "11 stock repetido", "bloqueante", "dos filas para el mismo modelo y talla")

    # 12 fechas y totales
    pc = p.merge(c[["id_cliente", "fecha_alta"]], on="id_cliente", how="left")
    for _, fila in pc[pc["fecha"] < pc["fecha_alta"]].iterrows():
        apuntar(inc, "pedidos", f"id_pedido={fila['id_pedido']}", "12 pedido anterior al alta del cliente", "advertencia", "se mantiene")
    if "total" in p.columns:
        suma = (l["cantidad"] * l["precio_unitario"]).groupby(l["id_pedido"]).sum()
        p2 = p.drop_duplicates("id_pedido").set_index("id_pedido")
        comunes = p2.index.intersection(suma.index)
        for idp in comunes:
            if abs(p2.at[idp, "total"] - suma[idp]) > 0.01:
                apuntar(inc, "pedidos", f"id_pedido={idp}", "12 total distinto de sus líneas", "advertencia", "se usan las líneas")

    if "referencia" in p.columns:
        for i, fila in p.iterrows():
            if not re.match(r"^(SO\d{3}|SINT\d{4})$", str(fila["referencia"])):
                apuntar(inc, "pedidos", f"id_pedido={fila['id_pedido']}", "13 referencia no válida", "advertencia", "tiene que ser SO000 o SINT0000")

    # quitar lo recuperable
    l_quitadas = l["id_pedido"].isin(quitar_pedidos) & ~l.index.isin(quitar_lineas)
    for i in l[l_quitadas].index:
        apuntar(inc, "lineas_pedido", f"id_linea={l.at[i, 'id_linea']}", "07 o 09 pedido quitado", "recuperable", "se quita porque su pedido no vale")
        quitar_lineas.add(i)

    d["pedidos"] = p[~p["id_pedido"].isin(quitar_pedidos)].copy()
    d["lineas_pedido"] = l.drop(index=list(quitar_lineas)).copy()
    d["stock"] = s.drop(index=list(quitar_stock)).copy()
    return d


def resumen_calidad(entrada, d, incidencias):
    filas = []
    for tabla, n in entrada.items():
        validas = len(d[tabla])
        de_tabla = incidencias[incidencias["tabla"] == tabla] if len(incidencias) else incidencias
        filas.append({
            "tabla": tabla,
            "filas_entrada": n,
            "filas_validas": validas,
            "filas_rechazadas": n - validas,
            "calidad_pct": round(validas / n * 100, 1) if n else 0,
            "bloqueantes": int((de_tabla["gravedad"] == "bloqueante").sum()) if len(de_tabla) else 0,
            "recuperables": int((de_tabla["gravedad"] == "recuperable").sum()) if len(de_tabla) else 0,
            "advertencias": int((de_tabla["gravedad"] == "advertencia").sum()) if len(de_tabla) else 0,
        })
    return pd.DataFrame(filas)


# merges

def unir(d):
    l = d["lineas_pedido"]
    p = d["pedidos"][["id_pedido", "fecha", "id_cliente", "estado", "tipo"]]
    m = d["modelos"][["id_modelo", "modelo", "categoria"]]
    c = d["clientes"][["id_cliente", "nombre"]].rename(columns={"nombre": "cliente"})

    df = l.merge(p, on="id_pedido", how="left")
    if df["estado"].isna().any():
        raise ErrorCarga("Hay líneas cuyo pedido no se encuentra")
    df = df.merge(m, on="id_modelo", how="left")
    df = df.merge(c, on="id_cliente", how="left")
    if len(df) != len(l):
        raise ErrorCarga("El cruce ha cambiado el número de líneas")
    df["importe_linea"] = df["cantidad"] * df["precio_unitario"]
    df["es_venta"] = df["estado"].isin(config.ESTADOS_VENTA)
    return df


# todo junto

def escribir_log(texto):
    config.LOGS.mkdir(exist_ok=True)
    with open(config.LOGS / "ejecuciones.log", "a", encoding="utf-8") as f:
        f.write(f"{datetime.now():%Y-%m-%d %H:%M:%S} | {texto}\n")


def procesar(carpeta, origen="REAL"):
    inicio = datetime.now()
    inc = []
    res = {"origen": origen, "carpeta": str(carpeta), "valido": False, "error": None,
           "fecha_proceso": inicio}

    datos = {}
    for nombre in config.COLUMNAS:
        try:
            datos[nombre] = leer_csv(carpeta, nombre)
        except ErrorCarga as e:
            apuntar(inc, nombre, "-", "01 fichero vacío o sin columnas", "bloqueante", str(e))

    res["incidencias"] = pd.DataFrame(inc, columns=["tabla", "registro", "regla", "gravedad", "detalle"])
    if len(datos) < len(config.COLUMNAS):
        errores = []
        for i in inc:
            errores.append(i["detalle"])
        res["error"] = "; ".join(errores)
        escribir_log(f"{origen} | error de carga | {res['error']}")
        return res

    res["manifiesto"] = manifiesto(carpeta, datos)
    entrada = {}
    for nombre, df in datos.items():
        entrada[nombre] = len(df)
    datos = convertir_tipos(datos)
    datos = validar(datos, inc)
    res["incidencias"] = pd.DataFrame(inc, columns=["tabla", "registro", "regla", "gravedad", "detalle"])
    res["calidad"] = resumen_calidad(entrada, datos, res["incidencias"])
    res["tablas"] = datos

    bloqueantes = res["incidencias"][res["incidencias"]["gravedad"] == "bloqueante"]
    if len(bloqueantes):
        res["error"] = f"{len(bloqueantes)} incidencias bloqueantes, no se publican resultados"
    else:
        try:
            res["lineas"] = unir(datos)
            res["valido"] = True
        except ErrorCarga as e:
            res["error"] = str(e)

    ruta_rec = Path(carpeta) / config.RECONCILIACION
    res["reconciliacion_sql"] = pd.read_csv(ruta_rec) if ruta_rec.exists() else None

    res["filas_validas"] = 0
    for df in datos.values():
        res["filas_validas"] += len(df)
    res["duracion"] = round((datetime.now() - inicio).total_seconds(), 2)
    estado = "correcto" if res["valido"] else "datos inválidos"
    escribir_log(f"{origen} | {estado} | filas válidas {res['filas_validas']} | {res['duracion']} s | {res['error'] or ''}")
    return res
