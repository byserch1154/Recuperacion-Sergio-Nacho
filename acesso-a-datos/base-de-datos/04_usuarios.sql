-- extensión para guardar las contraseñas con bcrypt
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- roles
INSERT INTO roles (nombre) VALUES
('Administrador'),
('Comercial'),
('Almacén');

-- permisos de cada rol
-- 1 es Administrador 2 es Comercial y 3 es Almacén
INSERT INTO permisos (id_rol, operacion, permitido) VALUES
(1, 'consultar_pedidos', true),
(1, 'crear_pedido', true),
(1, 'editar_pedido', true),
(1, 'confirmar_pedido', true),
(1, 'cancelar_pedido', true),
(1, 'entregar_pedido', true),
(1, 'eliminar_pedido', true),
(1, 'consultar_stock', true),
(1, 'ver_auditoria', true),
(1, 'gestionar_usuarios', true),
(1, 'exportar_usuarios', true),

(2, 'consultar_pedidos', true),
(2, 'crear_pedido', true),
(2, 'editar_pedido', true),
(2, 'confirmar_pedido', true),
(2, 'cancelar_pedido', true),
(2, 'entregar_pedido', false),
(2, 'eliminar_pedido', false),
(2, 'consultar_stock', true),
(2, 'ver_auditoria', false),
(2, 'gestionar_usuarios', false),
(2, 'exportar_usuarios', false),

(3, 'consultar_pedidos', true),
(3, 'crear_pedido', false),
(3, 'editar_pedido', false),
(3, 'confirmar_pedido', false),
(3, 'cancelar_pedido', false),
(3, 'entregar_pedido', true),
(3, 'eliminar_pedido', false),
(3, 'consultar_stock', true),
(3, 'ver_auditoria', false),
(3, 'gestionar_usuarios', false),
(3, 'exportar_usuarios', false);

-- usuarios con la contraseña guardada en bcrypt
INSERT INTO usuarios (username, password_hash, id_rol) VALUES
('admin', crypt('Admin#2026', gen_salt('bf', 10)), 1),
('comercial1', crypt('Comercial#2026', gen_salt('bf', 10)), 2),
('almacen1', crypt('Almacen#2026', gen_salt('bf', 10)), 3);

-- los pedidos que ya estaban los ha metido el comercial
UPDATE pedidos SET creado_por = 2;

-- comprobar un login
-- si la contraseña es correcta devuelve el usuario
SELECT u.username, r.nombre AS rol
FROM usuarios u
JOIN roles r ON r.id_rol = u.id_rol
WHERE u.username = 'comercial1'
  AND u.password_hash = crypt('Comercial#2026', u.password_hash);
