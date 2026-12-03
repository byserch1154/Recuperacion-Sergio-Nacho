-- exportación para python
-- cada consulta se ejecuta por separado y se descarga con el botón de descargar
-- los archivos van a la carpeta entrada_acc de python con estos nombres

-- clientes.csv
SELECT id_cliente, nombre, tipo, fecha_alta
FROM clientes
ORDER BY id_cliente;

-- modelos.csv
SELECT id_modelo, codigo, nombre AS modelo, categoria, precio_base
FROM modelos
ORDER BY id_modelo;

-- pedidos.csv
SELECT id_pedido, referencia, fecha, id_cliente, estado, tipo, total
FROM pedidos
ORDER BY id_pedido;

-- lineas_pedido.csv
SELECT id_linea, id_pedido, id_modelo, talla, cantidad, precio_unitario,
       id_personalizacion IS NOT NULL AS personalizada
FROM lineas_pedido
ORDER BY id_linea;

-- stock.csv
SELECT id_modelo, talla, stock_disponible, fecha_corte
FROM stock
ORDER BY id_modelo, talla;

-- reconciliacion_sql.csv
-- cifras de control para comparar con python
-- solo cuentan como venta los pedidos confirmados y entregados
SELECT COUNT(DISTINCT p.id_pedido) AS pedidos_venta,
       COUNT(l.id_linea) AS lineas_venta,
       SUM(l.cantidad) AS pares_venta,
       SUM(l.cantidad * l.precio_unitario) AS ingresos_venta
FROM pedidos p
JOIN lineas_pedido l ON l.id_pedido = p.id_pedido
WHERE p.estado IN ('confirmado', 'entregado');
