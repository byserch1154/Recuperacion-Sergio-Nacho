-- pruebas de restricciones transacciones y triggers
-- se ejecuta bloque a bloque seleccionando el bloque y pulsando F5

-- somos comercial1 que es el usuario 2
SET app.id_usuario = 2;


-- restricciones
-- estas 4 tienen que dar error

-- cantidad 0 lo para el CHECK ck_lineas_cantidad
INSERT INTO lineas_pedido (id_pedido, id_modelo, talla, cantidad, precio_unitario)
VALUES (9, 1, 40, 0, 89.00);

-- cliente que no existe lo para la FK fk_pedidos_clientes
INSERT INTO pedidos (id_cliente, fecha) VALUES (99, current_date);

-- talla 50 lo para el CHECK ck_lineas_talla
INSERT INTO lineas_pedido (id_pedido, id_modelo, talla, cantidad, precio_unitario)
VALUES (9, 1, 50, 1, 89.00);

-- email repetido lo para el UNIQUE uq_clientes_email
INSERT INTO clientes (nombre, email, tipo) VALUES ('Otra Ana', 'anagarcia@gmail.com', 'particular');


-- INSERT UPDATE y DELETE con un cliente de prueba

INSERT INTO clientes (nombre, email, tipo) VALUES ('Cliente Prueba', 'prueba@gmail.com', 'particular');
UPDATE clientes SET telefono = '699000000' WHERE email = 'prueba@gmail.com';
SELECT * FROM clientes WHERE email = 'prueba@gmail.com';
DELETE FROM clientes WHERE email = 'prueba@gmail.com';


-- prueba A
-- pedido custom de 40 pares para Club Halcones con COMMIT
-- el total lo pone el trigger y al confirmar se descuenta el stock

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


-- prueba C
-- cancelar ese pedido que es el último devuelve el stock

UPDATE pedidos SET estado = 'cancelado' WHERE id_pedido = (SELECT MAX(id_pedido) FROM pedidos);
SELECT talla, stock_disponible FROM stock WHERE id_modelo = 2 AND talla BETWEEN 40 AND 43 ORDER BY talla;
SELECT * FROM log_eventos ORDER BY id_evento DESC LIMIT 1;


-- prueba B
-- confirmar sin stock porque del Aero en la talla 38 hay 0 pares

INSERT INTO pedidos (id_cliente, fecha) VALUES (3, current_date);
INSERT INTO lineas_pedido (id_pedido, id_modelo, talla, cantidad, precio_unitario)
VALUES (currval('pedidos_id_pedido_seq'), 6, 38, 1, 105.00);

-- esto tiene que dar error
UPDATE pedidos SET estado = 'confirmado' WHERE id_pedido = (SELECT MAX(id_pedido) FROM pedidos);

-- sigue pendiente y el stock no ha cambiado
SELECT referencia, estado FROM pedidos ORDER BY id_pedido DESC LIMIT 1;
SELECT stock_disponible FROM stock WHERE id_modelo = 6 AND talla = 38;

-- lo borramos primero la línea y luego el pedido y queda en log_eventos
-- borrar pedidos solo lo puede hacer el administrador que es el usuario 1
SET app.id_usuario = 1;
DELETE FROM lineas_pedido WHERE id_pedido = (SELECT MAX(id_pedido) FROM pedidos);
DELETE FROM pedidos WHERE id_pedido = (SELECT MAX(id_pedido) FROM pedidos);
SELECT * FROM log_eventos ORDER BY id_evento DESC LIMIT 4;


-- permisos por rol

-- almacen1 que es el usuario 3 no puede crear ni confirmar pedidos y da error
SET app.id_usuario = 3;
INSERT INTO pedidos (id_cliente, fecha) VALUES (1, current_date);
UPDATE pedidos SET estado = 'confirmado' WHERE referencia = 'SO009';

-- pero sí puede entregar
UPDATE pedidos SET estado = 'entregado' WHERE referencia = 'SO004';

-- comercial1 no puede entregar ni borrar pedidos y da error
SET app.id_usuario = 2;
UPDATE pedidos SET estado = 'entregado' WHERE referencia = 'SO005';
DELETE FROM pedidos WHERE referencia = 'SO009';

-- SO004 queda entregado y SO005 y SO009 siguen igual
-- la entrega queda en el log con el usuario 3
SELECT referencia, estado FROM pedidos WHERE referencia IN ('SO004', 'SO005', 'SO009');
SELECT * FROM log_eventos ORDER BY id_evento DESC LIMIT 1;


-- no se pueden cambiar las líneas de un pedido confirmado
-- SO003 está confirmado y esto tiene que dar error
UPDATE lineas_pedido SET cantidad = 10 WHERE id_pedido = 3 AND talla = 40;


-- prueba D con ROLLBACK
-- dentro de la transacción se ven el pedido y su log y después del ROLLBACK no queda nada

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
