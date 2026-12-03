# configuración

from pathlib import Path

CARPETA = Path(__file__).parent

# carpetas
ENTRADA_REAL = CARPETA / "entrada_acc"
ENTRADA_SINTETICA = CARPETA / "datos_sinteticos"
SALIDA = CARPETA / "outputs"
LOGS = CARPETA / "logs"

# csv de acceso a datos y columnas obligatorias
COLUMNAS = {
    "clientes": ["id_cliente", "nombre", "tipo", "fecha_alta"],
    "modelos": ["id_modelo", "modelo", "categoria", "precio_base"],
    "pedidos": ["id_pedido", "fecha", "id_cliente", "estado", "tipo"],
    "lineas_pedido": ["id_linea", "id_pedido", "id_modelo", "talla", "cantidad", "precio_unitario"],
    "stock": ["id_modelo", "talla", "stock_disponible"],
}

# cifras sacadas con sql
RECONCILIACION = "reconciliacion_sql.csv"

# reglas
ESTADOS = ["pendiente", "confirmado", "entregado", "cancelado"]
ESTADOS_VENTA = ["confirmado", "entregado"]
TIPOS = ["estandar", "custom"]
TALLA_MIN = 38
TALLA_MAX = 46

# almacén
UMBRAL_STOCK = 5
DIAS_DEMANDA = 28

# abc
LIMITE_A = 0.80
LIMITE_B = 0.95

# rfm
RFM_DIAS_RECIENTE = 30
RFM_DIAS_RIESGO = 60

# semilla
SEMILLA = 42

# refresco del dashboard
REFRESCO = "60s"
