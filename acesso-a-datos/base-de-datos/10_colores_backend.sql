-- colores de catalogo de cada modelo
-- ejecutar despues de 02_datos

INSERT INTO colores_catalogo (id_modelo, codigo, nombre, orden, color_cuerpo, color_franja, color_puntera,
                              color_talon, color_suela, color_cordones, color_detalle) VALUES
((SELECT id_modelo FROM modelos WHERE codigo = 'court'), 'court-blanco-azul', 'Blanco / Azul', 1, 'Blanco', 'Azul eléctrico', 'Blanco', 'Azul eléctrico', 'Gris', 'Blanco', 'Azul eléctrico'),
((SELECT id_modelo FROM modelos WHERE codigo = 'court'), 'court-blanco-rojo', 'Blanco / Rojo', 2, 'Blanco', 'Rojo', 'Blanco', 'Rojo', 'Gris', 'Blanco', 'Rojo'),
((SELECT id_modelo FROM modelos WHERE codigo = 'court'), 'court-blanco-verde', 'Blanco / Verde', 3, 'Blanco', 'Verde', 'Blanco', 'Verde', 'Gris', 'Blanco', 'Verde'),
((SELECT id_modelo FROM modelos WHERE codigo = 'pulse'), 'pulse-negro-azul', 'Negro / Azul', 1, 'Negro', 'Azul eléctrico', 'Negro', 'Azul eléctrico', 'Blanco', 'Negro', 'Azul eléctrico'),
((SELECT id_modelo FROM modelos WHERE codigo = 'pulse'), 'pulse-negro-naranja', 'Negro / Naranja', 2, 'Negro', 'Naranja', 'Negro', 'Naranja', 'Blanco', 'Negro', 'Naranja'),
((SELECT id_modelo FROM modelos WHERE codigo = 'pulse'), 'pulse-negro-verde', 'Negro / Verde', 3, 'Negro', 'Verde', 'Negro', 'Verde', 'Blanco', 'Negro', 'Verde'),
((SELECT id_modelo FROM modelos WHERE codigo = 'high'), 'high-blanco-amarillo', 'Blanco / Amarillo', 1, 'Blanco', 'Amarillo', 'Blanco', 'Amarillo', 'Gris', 'Blanco', 'Amarillo'),
((SELECT id_modelo FROM modelos WHERE codigo = 'high'), 'high-blanco-azul', 'Blanco / Azul', 2, 'Blanco', 'Azul eléctrico', 'Blanco', 'Azul eléctrico', 'Gris', 'Blanco', 'Azul eléctrico'),
((SELECT id_modelo FROM modelos WHERE codigo = 'high'), 'high-blanco-rojo', 'Blanco / Rojo', 3, 'Blanco', 'Rojo', 'Blanco', 'Rojo', 'Gris', 'Blanco', 'Rojo'),
((SELECT id_modelo FROM modelos WHERE codigo = 'retro'), 'retro-gris-azul', 'Gris / Azul', 1, 'Gris', 'Azul eléctrico', 'Gris', 'Azul eléctrico', 'Blanco', 'Gris', 'Azul eléctrico'),
((SELECT id_modelo FROM modelos WHERE codigo = 'retro'), 'retro-gris-naranja', 'Gris / Naranja', 2, 'Gris', 'Naranja', 'Gris', 'Naranja', 'Blanco', 'Gris', 'Naranja'),
((SELECT id_modelo FROM modelos WHERE codigo = 'retro'), 'retro-gris-verde', 'Gris / Verde', 3, 'Gris', 'Verde', 'Gris', 'Verde', 'Blanco', 'Gris', 'Verde'),
((SELECT id_modelo FROM modelos WHERE codigo = 'street'), 'street-negro-azul', 'Negro / Azul', 1, 'Negro', 'Azul eléctrico', 'Negro', 'Azul eléctrico', 'Blanco', 'Negro', 'Azul eléctrico'),
((SELECT id_modelo FROM modelos WHERE codigo = 'street'), 'street-negro-rojo', 'Negro / Rojo', 2, 'Negro', 'Rojo', 'Negro', 'Rojo', 'Blanco', 'Negro', 'Rojo'),
((SELECT id_modelo FROM modelos WHERE codigo = 'street'), 'street-negro-verde', 'Negro / Verde', 3, 'Negro', 'Verde', 'Negro', 'Verde', 'Blanco', 'Negro', 'Verde'),
((SELECT id_modelo FROM modelos WHERE codigo = 'aero'), 'aero-negro-amarillo', 'Negro / Amarillo', 1, 'Negro', 'Amarillo', 'Negro', 'Amarillo', 'Blanco', 'Negro', 'Amarillo'),
((SELECT id_modelo FROM modelos WHERE codigo = 'aero'), 'aero-negro-azul', 'Negro / Azul', 2, 'Negro', 'Azul eléctrico', 'Negro', 'Azul eléctrico', 'Blanco', 'Negro', 'Azul eléctrico'),
((SELECT id_modelo FROM modelos WHERE codigo = 'aero'), 'aero-negro-rojo', 'Negro / Rojo', 3, 'Negro', 'Rojo', 'Negro', 'Rojo', 'Blanco', 'Negro', 'Rojo');
