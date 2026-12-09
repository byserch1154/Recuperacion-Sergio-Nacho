# datos sinteticos para el laboratorio
# python generador_datos.py

import random
import shutil
from datetime import date, timedelta

import pandas as pd

import config

N_CLIENTES = 40
N_PEDIDOS = 800

MODELOS = [
    ["court", "Court", "Urbano", 89],
    ["pulse", "Pulse", "Deportivo", 109],
    ["high", "High", "Baloncesto", 99],
    ["retro", "Retro", "Retro", 95],
    ["street", "Street", "Street", 92],
    ["aero", "Aero", "Running", 105],
    ["trail", "Trail", "Montaña", 115],
    ["club", "Club", "Equipos", 85],
    ["flex", "Flex", "Running", 99],
    ["urban", "Urban", "Urbano", 90],
    ["sprint", "Sprint", "Atletismo", 119],
    ["kids", "Kids", "Infantil", 69],
]

POPULARIDAD = [14, 12, 10, 10, 9, 9, 8, 7, 7, 6, 4, 4]

PESO_MES = [8, 8, 11, 12, 13, 11, 7, 6, 12, 13, 12, 10]

TALLAS = [38, 39, 40, 41, 42, 43, 44, 45, 46]
PESO_TALLA = [2, 4, 7, 10, 11, 10, 7, 4, 2]


def fecha_al_azar():
    anio = random.choice([2025, 2025, 2026])
    if anio == 2026:
        mes = random.choices(range(1, 7), weights=PESO_MES[:6])[0]
    else:
        mes = random.choices(range(1, 13), weights=PESO_MES)[0]
    dia = random.randint(1, 28)
    return date(anio, mes, dia)


def generar(semilla=config.SEMILLA):
    random.seed(semilla)

    modelos = []
    for i in range(len(MODELOS)):
        codigo, nombre, categoria, precio = MODELOS[i]
        modelos.append([i + 1, codigo, "SINT " + nombre, categoria, precio])
    modelos = pd.DataFrame(modelos, columns=["id_modelo", "codigo", "modelo", "categoria", "precio_base"])

    clientes = []
    for i in range(1, N_CLIENTES + 1):
        if random.random() < 0.25:
            tipo = "club"
        else:
            tipo = "particular"
        alta = date(2024, 12, 1) + timedelta(days=random.randint(0, 29))
        clientes.append([i, f"Cliente sintético {i}", tipo, alta])
    clientes = pd.DataFrame(clientes, columns=["id_cliente", "nombre", "tipo", "fecha_alta"])

    fechas = []
    for i in range(N_PEDIDOS):
        fechas.append(fecha_al_azar())
    fechas.sort()
    ultimo = fechas[-1]

    pedidos = []
    lineas = []
    for i in range(N_PEDIDOS):
        id_pedido = i + 1
        fecha = fechas[i]
        id_cliente = random.randint(1, N_CLIENTES)

        if clientes.at[id_cliente - 1, "tipo"] == "club":
            prob_custom = 0.6
        else:
            prob_custom = 0.1
        if random.random() < prob_custom:
            tipo = "custom"
        else:
            tipo = "estandar"

        dias = (ultimo - fecha).days
        if random.random() < 0.08:
            estado = "cancelado"
        elif dias < 20:
            estado = "pendiente"
        elif dias < 45:
            estado = "confirmado"
        else:
            estado = "entregado"

        id_modelo = random.choices(range(1, len(MODELOS) + 1), weights=POPULARIDAD)[0]
        precio_base = MODELOS[id_modelo - 1][3]
        n = random.choices([1, 2, 3], weights=[25, 45, 30])[0]
        tallas = []
        while len(tallas) < n:
            talla = random.choices(TALLAS, weights=PESO_TALLA)[0]
            if talla not in tallas:
                tallas.append(talla)

        total = 0
        for talla in tallas:
            if tipo == "custom":
                cantidad = random.randint(3, 11)
                precio = precio_base + random.choice([15, 20])
            else:
                cantidad = random.randint(1, 2)
                precio = precio_base
            total += cantidad * precio
            lineas.append([len(lineas) + 1, id_pedido, id_modelo, talla, cantidad, float(precio), tipo == "custom"])

        pedidos.append([id_pedido, f"SINT{id_pedido:04d}", fecha, id_cliente, estado, tipo, float(total)])

    pedidos = pd.DataFrame(pedidos, columns=["id_pedido", "referencia", "fecha", "id_cliente", "estado", "tipo", "total"])
    lineas = pd.DataFrame(lineas, columns=["id_linea", "id_pedido", "id_modelo", "talla", "cantidad",
                                           "precio_unitario", "personalizada"])

    stock = []
    for id_modelo in range(1, len(MODELOS) + 1):
        for talla in TALLAS:
            stock.append([id_modelo, talla, random.randint(0, 39), ultimo])
    stock = pd.DataFrame(stock, columns=["id_modelo", "talla", "stock_disponible", "fecha_corte"])

    return {"clientes": clientes, "modelos": modelos, "pedidos": pedidos, "lineas_pedido": lineas, "stock": stock}


def guardar(datos, carpeta):
    carpeta.mkdir(parents=True, exist_ok=True)
    for nombre, df in datos.items():
        df.to_csv(carpeta / f"{nombre}.csv", index=False)
    texto = "DATOS SINTÉTICOS generados con generador_datos.py. No son ventas reales.\n"
    (carpeta / "LEEME.txt").write_text(texto, encoding="utf-8")


def con_incidencias(origen, destino):
    destino.mkdir(parents=True, exist_ok=True)
    for f in origen.glob("*.csv"):
        shutil.copy(f, destino / f.name)

    p = pd.read_csv(destino / "pedidos.csv", dtype=str)
    p.loc[5, "fecha"] = "2025-02-30"
    p.loc[len(p)] = p.loc[10]
    p.to_csv(destino / "pedidos.csv", index=False)

    l = pd.read_csv(destino / "lineas_pedido.csv", dtype=str)
    l.loc[3, "id_pedido"] = "99999"
    l.loc[7, "cantidad"] = "-2"
    l.to_csv(destino / "lineas_pedido.csv", index=False)

    texto = "DATOS SINTÉTICOS CON ERRORES A PROPÓSITO para probar la validación.\n"
    (destino / "LEEME.txt").write_text(texto, encoding="utf-8")


if __name__ == "__main__":
    datos = generar()
    guardar(datos, config.ENTRADA_SINTETICA)
    con_incidencias(config.ENTRADA_SINTETICA, config.ENTRADA_SINTETICA / "con_incidencias")
    for nombre, df in datos.items():
        print(f"{nombre}: {len(df)} filas")
    print(f"guardado en {config.ENTRADA_SINTETICA}")
