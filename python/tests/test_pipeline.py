# pruebas
# py -m pytest

import shutil
import sys
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))

import analiticas
import config
import generador_datos
import pipeline


@pytest.fixture
def copia(tmp_path):
    destino = tmp_path / "acc"
    shutil.copytree(config.ENTRADA_REAL, destino)
    return destino


def poner(carpeta, nombre, columna, valor):
    df = pd.read_csv(carpeta / f"{nombre}.csv", dtype=str)
    df.loc[0, columna] = valor
    df.to_csv(carpeta / f"{nombre}.csv", index=False)


def duplicar(carpeta, nombre):
    df = pd.read_csv(carpeta / f"{nombre}.csv", dtype=str)
    df.loc[len(df)] = df.loc[0]
    df.to_csv(carpeta / f"{nombre}.csv", index=False)


def reglas(res):
    return res["incidencias"]["regla"].tolist()


# carga y esquema

def test_01_ruta_inexistente(tmp_path):
    res = pipeline.procesar(tmp_path / "no_existe")
    assert not res["valido"]
    assert "No existe" in res["error"]


def test_02_csv_vacio(copia):
    (copia / "stock.csv").write_text("")
    res = pipeline.procesar(copia)
    assert not res["valido"]
    assert "vacío" in res["error"]


def test_03_columna_ausente(copia):
    df = pd.read_csv(copia / "pedidos.csv", dtype=str)
    df = df.drop(columns="estado")
    df.to_csv(copia / "pedidos.csv", index=False)
    res = pipeline.procesar(copia)
    assert not res["valido"]
    assert "estado" in res["error"]


def test_04_fecha_corrupta(copia):
    poner(copia, "pedidos", "fecha", "2026-13-45")
    res = pipeline.procesar(copia)
    assert "04 fecha nula o imposible" in reglas(res)
    assert not res["valido"]


# integridad

def test_05_id_huerfano(copia):
    poner(copia, "lineas_pedido", "id_pedido", "999")
    res = pipeline.procesar(copia)
    assert "03 clave huérfana" in reglas(res)
    assert not res["valido"]


def test_06_id_duplicado(copia):
    duplicar(copia, "clientes")
    res = pipeline.procesar(copia)
    assert "02 id duplicado" in reglas(res)


def test_07_merge_no_multiplica_lineas(copia):
    res = pipeline.procesar(copia)
    assert len(res["lineas"]) == len(res["tablas"]["lineas_pedido"])
    duplicar(copia, "modelos")
    res = pipeline.procesar(copia)
    assert not res["valido"]


def test_08_cantidad_negativa(copia):
    antes = len(pd.read_csv(copia / "lineas_pedido.csv"))
    poner(copia, "lineas_pedido", "cantidad", "-3")
    res = pipeline.procesar(copia)
    assert "05 cantidad no válida" in reglas(res)
    assert len(res["tablas"]["lineas_pedido"]) == antes - 1


def test_09_el_csv_original_no_se_toca(copia):
    antes = (copia / "pedidos.csv").read_bytes()
    pipeline.procesar(copia)
    assert (copia / "pedidos.csv").read_bytes() == antes


# cálculos

def todo():
    return analiticas.calcular_todo(pipeline.procesar(config.ENTRADA_REAL))


def test_10_cancelados_no_son_venta():
    t = todo()
    cancelados = t["pedidos_unicos"][t["pedidos_unicos"]["estado"] == "cancelado"]
    assert not cancelados["es_venta"].any()
    ventas = t["lineas"][t["lineas"]["es_venta"]]["id_pedido"].values
    for id_pedido in cancelados["id_pedido"]:
        assert id_pedido not in ventas


def test_11_pedido_multilinea_cuenta_una_vez():
    t = todo()
    lineas = t["lineas"]
    id_pedido = lineas["id_pedido"].value_counts().idxmax()
    sus_lineas = lineas[lineas["id_pedido"] == id_pedido]
    pedido = t["pedidos_unicos"][t["pedidos_unicos"]["id_pedido"] == id_pedido]
    assert len(sus_lineas) > 1
    assert len(pedido) == 1
    assert pedido["num_lineas"].iloc[0] == len(sus_lineas)
    assert pedido["pares"].iloc[0] == sus_lineas["cantidad"].sum()


def test_12_importe_y_ticket_sin_duplicar():
    t = todo()
    k = t["kpis"].set_index("indicador")["valor"]
    ventas = t["lineas"][t["lineas"]["es_venta"]]
    ingresos = round(float(ventas["importe_linea"].sum()), 2)
    pedidos = ventas["id_pedido"].nunique()
    assert k["Ingresos (€)"] == ingresos
    assert k["Pedidos de venta"] == pedidos
    assert k["Ticket medio (€)"] == round(ingresos / pedidos, 2)


def test_13_coincide_con_sql():
    t = todo()
    assert t["reconciliacion"]["coincide"].all()


def test_14_filtro_vacio_no_restringe():
    res = pipeline.procesar(config.ENTRADA_REAL)
    a = analiticas.calcular_todo(res)
    b = analiticas.calcular_todo(res, {"desde": None, "hasta": None, "modelo": None, "talla": None, "tipo": None, "estado": None})
    assert a["kpis"]["valor"].astype(str).tolist() == b["kpis"]["valor"].astype(str).tolist()


# reproducibilidad

def test_15_misma_semilla_mismos_datos():
    a = generador_datos.generar(semilla=42)
    b = generador_datos.generar(semilla=42)
    assert a["lineas_pedido"].equals(b["lineas_pedido"])
    assert a["lineas_pedido"]["cantidad"].sum() == b["lineas_pedido"]["cantidad"].sum()


# temporalidad

def test_16_demanda_anterior_no_usa_el_futuro():
    res = pipeline.procesar(config.ENTRADA_SINTETICA)
    d = analiticas.demanda_modelo_mes(analiticas.variables_linea(res["lineas"]))
    modelo = d[d["modelo"] == d["modelo"].iloc[0]].reset_index(drop=True)
    assert modelo["demanda_mes_anterior"].iloc[1:].tolist() == modelo["unidades"].iloc[:-1].tolist()


def test_17_referencia_mal_escrita(copia):
    poner(copia, "pedidos", "referencia", "S0-1")
    res = pipeline.procesar(copia)
    assert "13 referencia no válida" in reglas(res)
    assert res["valido"]
