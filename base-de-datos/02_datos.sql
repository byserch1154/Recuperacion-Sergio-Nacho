-- modelos
INSERT INTO modelos (codigo, nombre, categoria, precio_base) VALUES
('court',  'SPEAKE Court',  'Urbano',      89.00),
('pulse',  'SPEAKE Pulse',  'Deportivo',  109.00),
('high',   'SPEAKE High',   'Baloncesto',  99.00),
('retro',  'SPEAKE Retro',  'Retro',       95.00),
('street', 'SPEAKE Street', 'Street',      92.00),
('aero',   'SPEAKE Aero',   'Running',    105.00);

-- clientes
INSERT INTO clientes (nombre, email, telefono, tipo, fecha_alta) VALUES
('Ana García',      'ana.garcia@example.com',    '600111222', 'particular', '2026-09-01'),
('Club Halcones',   'info@halcones.example.com', '911223344', 'club',       '2026-09-03'),
('Pedro Ruiz',      'pedro.ruiz@example.com',    NULL,        'particular', '2026-09-10'),
('Peña Los Linces', 'linces@example.com',        '622334455', 'club',       '2026-09-15'),
('Marta Sánchez',   'marta.s@example.com',       '633445566', 'particular', '2026-10-02');

-- stock por talla
INSERT INTO stock (id_modelo, talla, stock_disponible) VALUES
(1, 38, 12), (1, 39, 15), (1, 40, 20), (1, 41, 25), (1, 42, 25), (1, 43, 20), (1, 44, 15), (1, 45, 10), (1, 46, 6),
(2, 38, 10), (2, 39, 12), (2, 40, 18), (2, 41, 20), (2, 42, 22), (2, 43, 18), (2, 44, 12), (2, 45, 8),  (2, 46, 5),
(3, 38, 6),  (3, 39, 8),  (3, 40, 12), (3, 41, 15), (3, 42, 15), (3, 43, 14), (3, 44, 10), (3, 45, 6),  (3, 46, 2),
(4, 38, 8),  (4, 39, 10), (4, 40, 14), (4, 41, 16), (4, 42, 16), (4, 43, 12), (4, 44, 8),  (4, 45, 3),  (4, 46, 4),
(5, 38, 10), (5, 39, 4),  (5, 40, 15), (5, 41, 18), (5, 42, 18), (5, 43, 15), (5, 44, 10), (5, 45, 7),  (5, 46, 5),
(6, 38, 0),  (6, 39, 9),  (6, 40, 14), (6, 41, 16), (6, 42, 16), (6, 43, 14), (6, 44, 10), (6, 45, 6),  (6, 46, 3);

-- pedidos
INSERT INTO pedidos (id_cliente, fecha, estado, tipo) VALUES
(1, '2026-09-05', 'entregado',  'estandar'),
(3, '2026-09-12', 'entregado',  'estandar'),
(2, '2026-09-20', 'confirmado', 'custom'),
(5, '2026-10-02', 'confirmado', 'estandar'),
(4, '2026-10-08', 'confirmado', 'custom'),
(1, '2026-10-15', 'pendiente',  'custom'),
(3, '2026-10-21', 'cancelado',  'estandar'),
(2, '2026-10-28', 'pendiente',  'estandar'),
(5, '2026-11-03', 'pendiente',  'estandar'),
(4, '2026-11-10', 'pendiente',  'estandar');

-- lineas
INSERT INTO lineas_pedido (id_pedido, id_modelo, talla, cantidad, precio_unitario) VALUES
(1, 1, 42, 1, 89.00),
(2, 5, 43, 1, 92.00),
(2, 6, 43, 1, 105.00),
(4, 3, 41, 1, 99.00),
(7, 4, 43, 2, 95.00),
(8, 1, 39, 5, 89.00),
(8, 1, 40, 5, 89.00),
(8, 1, 41, 5, 89.00),
(9, 5, 40, 1, 92.00),
(10, 2, 42, 2, 109.00);

-- personalizados: precio + 15, y + 5 si lleva texto
-- SO003
INSERT INTO lineas_pedido (id_pedido, id_modelo, talla, cantidad, precio_unitario,
    color_cuerpo, color_franja, color_puntera, color_talon, color_suela, color_cordones, texto_suela) VALUES
(3, 2, 40, 4, 129.00, 'Negro', 'Azul eléctrico', 'Negro', 'Gris', 'Blanco', 'Azul eléctrico', 'HALCONES'),
(3, 2, 41, 6, 129.00, 'Negro', 'Azul eléctrico', 'Negro', 'Gris', 'Blanco', 'Azul eléctrico', 'HALCONES'),
(3, 2, 42, 8, 129.00, 'Negro', 'Azul eléctrico', 'Negro', 'Gris', 'Blanco', 'Azul eléctrico', 'HALCONES'),
(3, 2, 43, 6, 129.00, 'Negro', 'Azul eléctrico', 'Negro', 'Gris', 'Blanco', 'Azul eléctrico', 'HALCONES');

-- SO005
INSERT INTO lineas_pedido (id_pedido, id_modelo, talla, cantidad, precio_unitario,
    color_cuerpo, color_franja, color_puntera, color_talon, color_suela, color_cordones, texto_suela) VALUES
(5, 1, 40, 3, 109.00, 'Blanco', 'Rojo', 'Blanco', 'Rojo', 'Blanco', 'Negro', 'LINCES'),
(5, 1, 42, 5, 109.00, 'Blanco', 'Rojo', 'Blanco', 'Rojo', 'Blanco', 'Negro', 'LINCES'),
(5, 1, 44, 4, 109.00, 'Blanco', 'Rojo', 'Blanco', 'Rojo', 'Blanco', 'Negro', 'LINCES');

-- SO006
INSERT INTO lineas_pedido (id_pedido, id_modelo, talla, cantidad, precio_unitario,
    color_cuerpo, color_franja, color_puntera, color_talon, color_suela, color_cordones) VALUES
(6, 6, 41, 1, 120.00, 'Gris', 'Verde', 'Gris', 'Verde', 'Blanco', 'Amarillo');

-- total de cada pedido
UPDATE pedidos p
SET total = (SELECT SUM(l.cantidad * l.precio_unitario)
             FROM lineas_pedido l
             WHERE l.id_pedido = p.id_pedido);

SELECT referencia, estado, tipo, total FROM pedidos ORDER BY id_pedido;
