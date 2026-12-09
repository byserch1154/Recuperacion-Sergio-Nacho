# gráficas

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt


def nueva(titulo, origen):
    fig, ax = plt.subplots(figsize=(8, 4.5))
    ax.set_title(f"{titulo}\n({origen})", fontsize=11)
    return fig, ax


def sin_datos(titulo, origen):
    fig, ax = nueva(titulo, origen)
    ax.text(0.5, 0.5, "No hay ventas con estos filtros", ha="center", va="center")
    ax.axis("off")
    return fig


def serie_mensual(meses, origen):
    if meses.empty:
        return sin_datos("Ingresos por mes", origen)
    fig, ax = nueva("Ingresos por mes", origen)
    ax.plot(meses["mes"], meses["ingresos"], marker="o")
    ax.set_xlabel("mes")
    ax.set_ylabel("ingresos (€)")
    ax.tick_params(axis="x", rotation=45)
    fig.tight_layout()
    return fig


def ranking_modelos(abc, origen):
    if abc.empty:
        return sin_datos("Pares vendidos por modelo", origen)
    fig, ax = nueva("Pares vendidos por modelo", origen)
    datos = abc.sort_values("pares")
    ax.barh(datos["modelo"], datos["pares"])
    ax.set_xlabel("pares")
    fig.tight_layout()
    return fig


def pareto(abc, origen):
    if abc.empty:
        return sin_datos("Pareto de ingresos por modelo", origen)
    fig, ax = nueva("Pareto de ingresos por modelo", origen)
    ax.bar(abc["modelo"], abc["ingresos"], label="ingresos")
    ax.set_ylabel("ingresos (€)")
    ax.tick_params(axis="x", rotation=45)
    ax2 = ax.twinx()
    ax2.plot(abc["modelo"], abc["acumulado_pct"], color="red", marker="o", label="acumulado")
    ax2.axhline(80, color="gray", linestyle="--")
    ax2.set_ylabel("acumulado (%)")
    ax2.set_ylim(0, 105)
    fig.legend(loc="lower right")
    fig.tight_layout()
    return fig


def histograma_importe(pedidos, origen):
    if not pedidos["es_venta"].any():
        return sin_datos("Importe de los pedidos de venta", origen)
    fig, ax = nueva("Importe de los pedidos de venta", origen)
    ax.hist(pedidos.loc[pedidos["es_venta"], "importe"], bins=20)
    ax.set_xlabel("importe del pedido (€)")
    ax.set_ylabel("número de pedidos")
    fig.tight_layout()
    return fig


def boxplot_tipo(pedidos, origen):
    if not pedidos["es_venta"].any():
        return sin_datos("Importe por tipo de pedido", origen)
    fig, ax = nueva("Importe por tipo de pedido", origen)
    ventas = pedidos[pedidos["es_venta"]]
    tipos = sorted(ventas["tipo"].unique())
    datos = []
    for t in tipos:
        datos.append(ventas.loc[ventas["tipo"] == t, "importe"])
    ax.boxplot(datos, tick_labels=tipos)
    ax.set_ylabel("importe del pedido (€)")
    fig.tight_layout()
    return fig


def mapa_calor_talla(matriz, origen):
    if matriz.empty:
        return sin_datos("Pares vendidos por modelo y talla", origen)
    fig, ax = nueva("Pares vendidos por modelo y talla", origen)
    imagen = ax.imshow(matriz.values, cmap="Blues", aspect="auto")
    ax.set_xticks(range(len(matriz.columns)), matriz.columns)
    ax.set_yticks(range(len(matriz.index)), matriz.index)
    ax.set_xlabel("talla")
    fig.colorbar(imagen, ax=ax, label="pares")
    fig.tight_layout()
    return fig


def dispersion_clientes(rfm, origen):
    if not (rfm["frecuencia"] > 0).any():
        return sin_datos("Clientes: pedidos frente a gasto", origen)
    fig, ax = nueva("Clientes: pedidos frente a gasto", origen)
    compran = rfm[rfm["frecuencia"] > 0]
    for seg, grupo in compran.groupby("segmento"):
        ax.scatter(grupo["frecuencia"], grupo["monetario"], label=seg)
    ax.set_xlabel("pedidos de venta")
    ax.set_ylabel("gasto (€)")
    ax.legend()
    fig.tight_layout()
    return fig


def comparativa_custom(tipos, origen):
    if tipos.empty:
        return sin_datos("Custom frente a estándar", origen)
    fig, ax = nueva("Custom frente a estándar", origen)
    ax.bar(tipos["tipo"], tipos["cuota_ingresos_pct"], label="% de ingresos")
    ax.bar(tipos["tipo"], tipos["tasa_cancelacion_pct"], width=0.4, label="% cancelados")
    ax.set_ylabel("porcentaje")
    ax.legend()
    fig.tight_layout()
    return fig
