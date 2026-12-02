-- ficha de fabricación para el taller de PSP
-- la referencia del pedido es la misma que tiene el pedido de venta en Odoo
-- el CSV se saca ejecutando la consulta en pgAdmin y pulsando el botón de descargar

SELECT p.referencia, c.nombre AS cliente, m.nombre AS modelo,
       pe.color_cuerpo, pe.color_franja, pe.color_puntera, pe.color_talon,
       pe.color_suela, pe.color_cordones, COALESCE(pe.texto_suela, '') AS texto_suela,
       l.talla, l.cantidad
FROM lineas_pedido l
JOIN pedidos p ON p.id_pedido = l.id_pedido
JOIN clientes c ON c.id_cliente = p.id_cliente
JOIN modelos m ON m.id_modelo = l.id_modelo
JOIN personalizaciones pe ON pe.id_personalizacion = l.id_personalizacion
WHERE p.estado <> 'cancelado'
ORDER BY p.referencia, l.talla;
