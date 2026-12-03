-- pruebas bloque a bloque

-- comercial1
SET app.id_usuario = 2;


-- restricciones que tienen que dar error

-- cantidad 0
INSERT INTO lineas_pedido (id_pedido, id_modelo, talla, cantidad, precio_unitario)
VALUES (9, 1, 40, 0, 89.00);

-- cliente que no existe
INSERT INTO pedidos (id_cliente, fecha) VALUES (99, current_date);

-- talla 50
INSERT INTO lineas_pedido (id_pedido, id_modelo, talla, cantidad, precio_unitario)
VALUES (9, 1, 50, 1, 89.00);

-- email repetido
INSERT INTO clientes (nombre, email, tipo) VALUES ('Otra Ana', 'anagarcia@gmail.com', 'particular');


-- insert update y delete

INSERT INTO clientes (nombre, email, tipo) VALUES ('Cliente Prueba', 'prueba@gmail.com', 'particular');
UPDATE clientes SET telefono = '699000000' WHERE email = 'prueba@gmail.com';
SELECT * FROM clientes WHERE email = 'prueba@gmail.com';
DELETE FROM clientes WHERE email = 'prueba@gmail.com';


-- prueba A pedido de 40 pares con COMMIT

SELECT talla, stock_disponible FROM stock WHERE id_modelo = 2 AND talla BETWEEN 40 AND 43 ORDER BY talla;

BEGIN;
INSERT INTO pedidos (id_cliente, fecha, tipo) VALUES (2, current_date, 'custom');
INSERT INTO lineas_pedido (id_pedido, id_modelo, talla, cantidad, precio_unitario, id_personalizacion) VALUES
(currval('pedidos_id_pedido_seq'), 2, 40, 8, 129.00, 1),
(currval('pedidos_id_pedido_seq'), 2, 41, 12, 129.00, 1),
(currval('pedidos_id_pedido_seq'), 2, 42, 12, 129.00, 1),
(currval('pedidos_id_pedido_seq'), 2, 43, 8, 129.00, 1);
UPDATE pedidos SET estado = 'confirmado' WHERE id_pedido = currval('pedidos_id_pedido_seq');
COMMIT;

SELECT referencia, estado, tipo, total FROM pedidos ORDER BY id_pedido DESC LIMIT 1;
SELECT talla, stock_disponible FROM stock WHERE id_modelo = 2 AND talla BETWEEN 40 AND 43 ORDER BY talla;
SELECT * FROM log_eventos ORDER BY id_evento;


-- prueba C cancelar

UPDATE pedidos SET estado = 'cancelado' WHERE id_pedido = (SELECT MAX(id_pedido) FROM pedidos);
SELECT talla, stock_disponible FROM stock WHERE id_modelo = 2 AND talla BETWEEN 40 AND 43 ORDER BY talla;
SELECT * FROM log_eventos ORDER BY id_evento DESC LIMIT 1;


-- prueba B sin stock del Aero talla 38

INSERT INTO pedidos (id_cliente, fecha) VALUES (3, current_date);
INSERT INTO lineas_pedido (id_pedido, id_modelo, talla, cantidad, precio_unitario)
VALUES (currval('pedidos_id_pedido_seq'), 6, 38, 1, 105.00);

UPDATE pedidos SET estado = 'confirmado' WHERE id_pedido = (SELECT MAX(id_pedido) FROM pedidos);

SELECT referencia, estado FROM pedidos ORDER BY id_pedido DESC LIMIT 1;
SELECT stock_disponible FROM stock WHERE id_modelo = 6 AND talla = 38;

-- lo borra el admin
SET app.id_usuario = 1;
DELETE FROM lineas_pedido WHERE id_pedido = (SELECT MAX(id_pedido) FROM pedidos);
DELETE FROM pedidos WHERE id_pedido = (SELECT MAX(id_pedido) FROM pedidos);
SELECT * FROM log_eventos ORDER BY id_evento DESC LIMIT 4;


-- permisos

-- almacen1 no puede crear ni confirmar
SET app.id_usuario = 3;
INSERT INTO pedidos (id_cliente, fecha) VALUES (1, current_date);
UPDATE pedidos SET estado = 'confirmado' WHERE referencia = 'SO009';

-- pero sí entregar
UPDATE pedidos SET estado = 'entregado' WHERE referencia = 'SO004';

-- comercial1 no puede entregar ni borrar
SET app.id_usuario = 2;
UPDATE pedidos SET estado = 'entregado' WHERE referencia = 'SO005';
DELETE FROM pedidos WHERE referencia = 'SO009';

SELECT referencia, estado FROM pedidos WHERE referencia IN ('SO004', 'SO005', 'SO009');
SELECT * FROM log_eventos ORDER BY id_evento DESC LIMIT 1;


-- no se puede cambiar una línea de un pedido confirmado
UPDATE lineas_pedido SET cantidad = 10 WHERE id_pedido = 3 AND talla = 40;


-- prueba D ROLLBACK

SELECT COUNT(*) FROM pedidos;
SELECT COUNT(*) FROM log_eventos;

BEGIN;
INSERT INTO pedidos (id_cliente, fecha) VALUES (5, current_date);
INSERT INTO lineas_pedido (id_pedido, id_modelo, talla, cantidad, precio_unitario)
VALUES (currval('pedidos_id_pedido_seq'), 4, 41, 2, 95.00);
SELECT COUNT(*) FROM pedidos;
SELECT COUNT(*) FROM log_eventos;
ROLLBACK;

SELECT COUNT(*) FROM pedidos;
SELECT COUNT(*) FROM log_eventos;
