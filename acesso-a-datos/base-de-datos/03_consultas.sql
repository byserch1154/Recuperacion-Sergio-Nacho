-- 1. Pedidos con el nombre del cliente
SELECT p.referencia, p.fecha, c.nombre AS cliente, p.estado, p.total
FROM pedidos p
JOIN clientes c ON c.id_cliente = p.id_cliente
ORDER BY p.fecha;

-- 2. Detalle del pedido SO003
SELECT p.referencia, m.nombre AS modelo, l.talla, l.cantidad, l.precio_unitario
FROM lineas_pedido l
JOIN pedidos p ON p.id_pedido = l.id_pedido
JOIN modelos m ON m.id_modelo = l.id_modelo
WHERE p.referencia = 'SO003';

-- 3. Pares vendidos por modelo
SELECT m.nombre AS modelo, SUM(l.cantidad) AS pares
FROM lineas_pedido l
JOIN modelos m ON m.id_modelo = l.id_modelo
JOIN pedidos p ON p.id_pedido = l.id_pedido
WHERE p.estado <> 'cancelado'
GROUP BY m.nombre
ORDER BY pares DESC;

-- 4. Lo que ha gastado cada cliente
SELECT c.nombre, COUNT(p.id_pedido) AS num_pedidos, SUM(p.total) AS gastado
FROM clientes c
JOIN pedidos p ON p.id_cliente = c.id_cliente
WHERE p.estado <> 'cancelado'
GROUP BY c.nombre
ORDER BY gastado DESC;

-- 5. Clientes que han gastado más de 1000 €
SELECT c.nombre, SUM(p.total) AS gastado
FROM clientes c
JOIN pedidos p ON p.id_cliente = c.id_cliente
WHERE p.estado <> 'cancelado'
GROUP BY c.nombre
HAVING SUM(p.total) > 1000;

-- 6. Modelos con menos de 100 pares en stock
SELECT m.nombre, SUM(s.stock_disponible) AS stock_total
FROM stock s
JOIN modelos m ON m.id_modelo = s.id_modelo
GROUP BY m.nombre
HAVING SUM(s.stock_disponible) < 100;

-- 7. Pedidos que cuestan más que la media
SELECT referencia, total
FROM pedidos
WHERE total > (SELECT AVG(total) FROM pedidos)
ORDER BY total DESC;

-- 8. Tallas agotadas o con menos de 5 pares
SELECT m.nombre, s.talla, s.stock_disponible
FROM stock s
JOIN modelos m ON m.id_modelo = s.id_modelo
WHERE s.stock_disponible < 5
ORDER BY s.stock_disponible;

-- 9. Pedidos de septiembre (búsqueda por periodo)
SELECT referencia, fecha, estado, total
FROM pedidos
WHERE fecha BETWEEN '2026-09-01' AND '2026-09-30'
ORDER BY fecha;

-- 10. Pares pedidos por talla (sin cancelados)
SELECT l.talla, SUM(l.cantidad) AS pares
FROM lineas_pedido l
JOIN pedidos p ON p.id_pedido = l.id_pedido
WHERE p.estado <> 'cancelado'
GROUP BY l.talla
ORDER BY l.talla;

-- 11. Indicadores: pedidos e importe de ventas (los cancelados no cuentan)
SELECT COUNT(*) AS pedidos, SUM(total) AS importe_ventas
FROM pedidos
WHERE estado <> 'cancelado';

-- 12. Pares solicitados en total (sin cancelados)
SELECT SUM(l.cantidad) AS pares
FROM lineas_pedido l
JOIN pedidos p ON p.id_pedido = l.id_pedido
WHERE p.estado <> 'cancelado';

-- 13. Pedidos por estado
SELECT estado, COUNT(*) AS pedidos
FROM pedidos
GROUP BY estado
ORDER BY estado;
