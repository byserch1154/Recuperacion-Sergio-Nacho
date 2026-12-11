# Python

Analisis de los datos de la base speake_rec. Lee los csv que exportamos desde Acceso a Datos, los valida, saca indicadores, graficas, informes y un dashboard con Streamlit.

## Instalar

Hace falta Python 3.11 o mas.

```
py -m pip install -r requirements.txt
```

Librerias que usa (estan en requirements.txt): pandas, numpy, matplotlib, scikit-learn, streamlit y pytest.

## Sacar los csv de Acceso a Datos

Hay dos formas:

- Desde el panel del backend con el boton Exportar CSV PSP/Python (con EXPORT_DIR=../../python/entrada_acc en el .env del backend).
- En pgAdmin, ejecutando las consultas de acesso-a-datos/base-de-datos/09_exportar_csv.sql y guardando cada resultado en entrada_acc.

Los ficheros son:

- clientes.csv
- modelos.csv
- pedidos.csv
- lineas_pedido.csv
- stock.csv
- reconciliacion_sql.csv

Los csv van en UTF-8, separados por comas, con punto decimal y fechas AAAA-MM-DD.

Las columnas de cada csv, su tipo y que se hace si faltan estan en diccionario_datos.md.

## Ejecutar por consola

```
py main.py
py main.py --modo sintetico
py main.py --tarea calidad
py main.py --desde 2026-09-01 --hasta 2026-09-30 --tipo custom
```

- --modo: real (por defecto) o sintetico
- --tarea: calidad, descriptivo, segmentacion, informe o todo
- --entrada y --salida: cambiar las carpetas

Los resultados se guardan en outputs/real o outputs/sintetico.

## Filtros

Se puede filtrar por fecha desde, fecha hasta, modelo, talla, tipo y estado. Funcionan igual en main.py y en el dashboard. Si no se pone un filtro no filtra nada.

## Dashboard

```
py -m streamlit run app_dashboard.py
```

Tiene las pestañas Direccion, Producto y ventas, Clientes, Almacen y Calidad y auditoria. Los colores se cambian en .streamlit/config.toml.

## Actualizacion cada 60 segundos

El dashboard usa st.fragment(run_every="60s"). Cada minuto vuelve a leer los csv, los valida y recalcula todo. Tambien hay un boton para actualizar a mano.

Arriba sale la hora de la ultima comprobacion, la de la ultima actualizacion valida, las filas validas y el estado.

Meter un pedido en PostgreSQL no cambia los csv. Para que el dashboard lo vea hay que volver a exportar.

## Probar con datos nuevos

1. Abrir el dashboard.
2. Meter un pedido nuevo desde la web o el panel y confirmarlo.
3. Volver a exportar los csv a entrada_acc (boton Exportar CSV PSP/Python).
4. Esperar al siguiente minuto y ver que suben los pedidos, los pares y los ingresos.

## Si llega un csv malo

El dashboard avisa con un mensaje, apunta la incidencia en outputs y no enseña calculos a medias. Se queda con el ultimo resultado bueno marcado como DESACTUALIZADO.

Para recuperarlo solo hay que volver a exportar el csv bien. En el siguiente minuto vuelve a salir correcto.

## Datos reales y sinteticos

- entrada_acc: datos reales exportados de la base. Es lo que sale en el dashboard por defecto.
- datos_sinteticos: datos inventados con generador_datos.py (semilla 42). Se usan para el KMeans porque con 5 clientes reales no se puede. Siempre salen marcados como sinteticos.
- datos_sinteticos/con_incidencias: copia con errores a proposito para probar la validacion.

```
py generador_datos.py
```

## Pruebas

```
py -m pytest
```

## Archivos

- config.py: rutas y valores fijos
- pipeline.py: leer los csv, reglas de calidad y merges
- analiticas.py: calculos y kpis
- graficos.py: graficas
- informes.py: informes
- main.py: ejecutar por consola
- app_dashboard.py: dashboard
- generador_datos.py: datos sinteticos
- tests: pruebas
- diccionario_datos.md: columnas de cada csv
