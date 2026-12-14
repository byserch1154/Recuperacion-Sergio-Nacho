# ejecución por consola
# py main.py

import argparse
from datetime import datetime
from pathlib import Path

import matplotlib.pyplot as plt

import analiticas
import config
import graficos
import informes
import pipeline

EJECUCION = datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def leer_argumentos():
    p = argparse.ArgumentParser(description="Análisis de datos de Sneaker Factory")
    p.add_argument("--modo", choices=["real", "sintetico"], default="real")
    p.add_argument("--entrada", help="carpeta con los CSV (si no se pone, la del modo)")
    p.add_argument("--salida", help="carpeta donde se guardan los resultados")
    p.add_argument("--tarea", choices=["calidad", "descriptivo", "segmentacion", "informe", "todo"], default="todo")
    p.add_argument("--desde")
    p.add_argument("--hasta")
    p.add_argument("--modelo")
    p.add_argument("--talla", type=int)
    p.add_argument("--tipo", choices=config.TIPOS)
    p.add_argument("--estado", choices=config.ESTADOS)
    return p.parse_args()


def guardar_csv(df, carpeta, nombre, origen, filtros, indice=False):
    df = df.copy()
    df["origen"] = origen
    df["ejecucion"] = EJECUCION
    df["filtros"] = str(filtros) if filtros else "ninguno"
    df.to_csv(carpeta / f"{nombre}.csv", index=indice, encoding="utf-8")


def main():
    a = leer_argumentos()
    origen = "REAL" if a.modo == "real" else "SINTETICO"
    entrada = Path(a.entrada) if a.entrada else (config.ENTRADA_REAL if a.modo == "real" else config.ENTRADA_SINTETICA)
    salida = Path(a.salida) if a.salida else config.SALIDA / a.modo
    (salida / "graficos").mkdir(parents=True, exist_ok=True)
    filtros = {}
    if a.desde:
        filtros["desde"] = a.desde
    if a.hasta:
        filtros["hasta"] = a.hasta
    if a.modelo:
        filtros["modelo"] = a.modelo
    if a.talla:
        filtros["talla"] = a.talla
    if a.tipo:
        filtros["tipo"] = a.tipo
    if a.estado:
        filtros["estado"] = a.estado

    print(f"Origen {origen} desde {entrada}")
    res = pipeline.procesar(entrada, origen)

    guardar_csv(res["incidencias"], salida, "incidencias", origen, filtros)
    if "calidad" in res:
        guardar_csv(res["calidad"], salida, "resumen_calidad", origen, filtros)
        guardar_csv(res["manifiesto"], salida, "manifiesto", origen, filtros)
    print(f"Incidencias: {len(res['incidencias'])}")
    if not res["valido"]:
        print(f"ERROR: {res['error']}")
        return 1
    if a.tarea == "calidad":
        print(res["calidad"].to_string(index=False))
        return 0

    t = analiticas.calcular_todo(res, filtros)
    if t["vacio"]:
        print("No hay datos con esos filtros")
        return 0

    with open(salida / "linaje.txt", "w", encoding="utf-8") as f:
        f.write(f"origen: {origen}\ncarpeta: {entrada}\nejecutado: {EJECUCION}\n"
                f"filtros: {filtros or 'ninguno'}\n")

    if a.tarea in ["descriptivo", "todo", "informe"]:
        for nombre in ["pedidos_unicos", "kpis", "ventas_por_mes", "modelos_abc", "custom_vs_estandar",
                       "stock_cobertura", "anomalias", "margen", "reconciliacion", "demanda_modelo_mes",
                        "talla_mas_pedida", "estadisticos"]:
            guardar_csv(t[nombre], salida, nombre, origen, filtros)
        for nombre in ["matriz_modelo_talla", "proporcion_talla", "matriz_modelo_mes", "cohortes"]:
            guardar_csv(t[nombre], salida, nombre, origen, filtros, indice=True)

        figuras = {
            "01_serie_mensual": graficos.serie_mensual(t["ventas_por_mes"], origen),
            "02_ranking_modelos": graficos.ranking_modelos(t["modelos_abc"], origen),
            "03_pareto": graficos.pareto(t["modelos_abc"], origen),
            "04_histograma_importe": graficos.histograma_importe(t["pedidos_unicos"], origen),
            "05_boxplot_tipo": graficos.boxplot_tipo(t["pedidos_unicos"], origen),
            "06_mapa_calor_talla": graficos.mapa_calor_talla(t["matriz_modelo_talla"], origen),
            "07_dispersion_clientes": graficos.dispersion_clientes(t["clientes_rfm"], origen),
            "08_comparativa_custom": graficos.comparativa_custom(t["custom_vs_estandar"], origen),
        }
        for nombre, fig in figuras.items():
            fig.savefig(salida / "graficos" / f"{nombre}.png", dpi=100)
            plt.close(fig)
        print(t["kpis"][["indicador", "valor"]].to_string(index=False))

    k_info = ""
    if a.tarea in ["segmentacion", "todo", "informe"]:
        guardar_csv(t["clientes_rfm"], salida, "clientes_rfm", origen, filtros)
        k, aviso = analiticas.kmeans_clientes(t["clientes_rfm"])
        if k is None:
            k_info = aviso
        else:
            guardar_csv(k["pruebas_k"], salida, "kmeans_pruebas_k", origen, filtros)
            guardar_csv(k["resumen"], salida, "kmeans_resumen", origen, filtros)
            k_info = f"KMeans con k={k['k']} (el que mejor silhouette da)."
        print(k_info)

    if a.tarea in ["informe", "todo"]:
        (salida / "informe_tecnico.md").write_text(informes.informe_tecnico(res, t, filtros, k_info), encoding="utf-8")
        (salida / "informe_ejecutivo.md").write_text(informes.informe_ejecutivo(res, t), encoding="utf-8")

    print(f"Resultados en {salida}")
    return 0


if __name__ == "__main__":
    main()
