# Diccionario de datos

Todos los CSV vienen de la base `speake_rec` con `09_exportar_csv.sql`. Van en UTF-8, separados por comas, con el punto como decimal y las fechas en formato `AAAA-MM-DD`. Los importes están en euros. Los id son identificadores: sirven para unir tablas y nunca se suman ni se hacen medias con ellos.

## clientes.csv

| Columna | Significado | Tipo | Valores | Si falta |
| --- | --- | --- | --- | --- |
| id_cliente | Identificador del cliente | entero | único | bloqueante |
| nombre | Nombre o club | texto | | se deja vacío |
| tipo | particular o club | texto | particular, club | se deja vacío |
| fecha_alta | Día de alta | fecha | | regla 12 no se puede comprobar |

No se exportan email ni teléfono porque para el análisis no hacen falta.

## modelos.csv

| Columna | Significado | Tipo | Valores | Si falta |
| --- | --- | --- | --- | --- |
| id_modelo | Identificador del modelo | entero | único | bloqueante |
| codigo | Código corto | texto | court, pulse etc | |
| modelo | Nombre comercial | texto | | |
| categoria | Urbano, Running etc | texto | | |
| precio_base | Precio sin personalizar | decimal, € | mayor que 0 | |

## pedidos.csv

| Columna | Significado | Tipo | Valores | Si falta |
| --- | --- | --- | --- | --- |
| id_pedido | Identificador del pedido | entero | único | bloqueante |
| referencia | SO001, SO002 etc igual que en Odoo | texto | | |
| fecha | Día del pedido | fecha | no futura | bloqueante |
| id_cliente | Cliente del pedido | entero | existe en clientes | se quita el pedido |
| estado | Estado del pedido | texto | pendiente, confirmado, entregado, cancelado | se quita el pedido |
| tipo | estandar o custom | texto | estandar, custom | |
| total | Total que guarda la base | decimal, € | | solo para comprobar |

## lineas_pedido.csv

| Columna | Significado | Tipo | Valores | Si falta |
| --- | --- | --- | --- | --- |
| id_linea | Identificador de la línea | entero | único | bloqueante |
| id_pedido | Pedido al que pertenece | entero | existe en pedidos | se quita la línea |
| id_modelo | Modelo | entero | existe en modelos | se quita la línea |
| talla | Talla | entero | de 38 a 46 | se quita la línea |
| cantidad | Pares | entero | mayor que 0 | se quita la línea |
| precio_unitario | Precio de cada par | decimal, € | 0 o más | se quita la línea |
| personalizada | Si lleva diseño | true o false | | se toma como false |

## stock.csv

| Columna | Significado | Tipo | Valores | Si falta |
| --- | --- | --- | --- | --- |
| id_modelo | Modelo | entero | existe en modelos | bloqueante |
| talla | Talla | entero | de 38 a 46 | |
| stock_disponible | Pares en almacén | entero | 0 o más | se quita la fila |
| fecha_corte | Día de la foto del stock | fecha y hora | | |

## reconciliacion_sql.csv

Una fila con `pedidos_venta`, `lineas_venta`, `pares_venta` e `ingresos_venta` calculados en SQL. Python calcula lo mismo y lo compara.

## Reglas de negocio

- Venta = pedido confirmado o entregado. Los pendientes y cancelados salen en la actividad pero no cuentan como venta.
- Ingresos = suma de cantidad × precio_unitario de las líneas de venta. No hay costes, así que no se calcula margen.
- Fecha de referencia = el último pedido que hay en los datos.

## Variables derivadas

| Variable | Familia | Unidad | Nivel | Cuándo se conoce |
| --- | --- | --- | --- | --- |
| anio, mes, trimestre, dia_semana | Calendario | | línea | al hacer el pedido |
| antiguedad_dias | Calendario | días | línea | en la fecha de referencia |
| importe_linea | Economía | € | línea | al hacer el pedido |
| ticket del pedido (importe) | Economía | € | pedido | al hacer el pedido |
| precio_medio_par | Economía | € por par | pedido | al hacer el pedido |
| num_lineas, num_modelos | Economía | líneas | pedido | al hacer el pedido |
| frecuencia | Comportamiento | pedidos | cliente | en la fecha de referencia |
| porcentaje_custom | Comportamiento | % | cliente | en la fecha de referencia |
| intervalo_entre_compras | Comportamiento | días | cliente | en la fecha de referencia |
| unidades | Demanda | pares | modelo y mes | al cerrar el mes |
| demanda_mes_anterior | Demanda | pares | modelo y mes | antes de empezar el mes |
| media_3_meses_previos | Demanda | pares | modelo y mes | antes de empezar el mes |
| talla_mas_pedida | Operaciones | talla | modelo | en la fecha de referencia |
| alerta_stock | Operaciones | sí o no | modelo y talla | en la fecha del stock |
| cobertura_semanas | Operaciones | semanas | modelo y talla | en la fecha del stock |

`demanda_mes_anterior` y `media_3_meses_previos` solo miran meses pasados, para no usar datos del futuro. Si un modelo no tuvo ventas un mes, se coge el último mes en que sí las tuvo.
