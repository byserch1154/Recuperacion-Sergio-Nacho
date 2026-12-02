-- permisos por rol: antes de tocar pedidos o líneas se mira la tabla permisos
-- el usuario sale de app.id_usuario (como en la auditoría)
-- si no tiene permiso o está desactivado da error y no se cambia nada


-- devuelve error si el usuario actual no puede hacer la operación
CREATE FUNCTION comprobar_permiso(p_operacion varchar) RETURNS void AS $$
DECLARE
    v_permitido boolean;
BEGIN
    SELECT pe.permitido INTO v_permitido
    FROM usuarios u
    JOIN permisos pe ON pe.id_rol = u.id_rol
    WHERE u.id_usuario = usuario_actual()
      AND u.activo = true
      AND pe.operacion = p_operacion;

    IF v_permitido IS NULL OR v_permitido = false THEN
        RAISE EXCEPTION 'El usuario % no tiene permiso para %', usuario_actual(), p_operacion;
    END IF;
END;
$$ LANGUAGE plpgsql;


-- PEDIDOS (BEFORE): crear, cambiar de estado, editar o borrar
CREATE FUNCTION permisos_pedidos() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM comprobar_permiso('crear_pedido');
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        -- el total lo cambia el trigger de las líneas, eso no se comprueba
        IF OLD.estado <> NEW.estado THEN
            IF NEW.estado = 'confirmado' THEN
                PERFORM comprobar_permiso('confirmar_pedido');
            ELSIF NEW.estado = 'cancelado' THEN
                PERFORM comprobar_permiso('cancelar_pedido');
            ELSIF NEW.estado = 'entregado' THEN
                PERFORM comprobar_permiso('entregar_pedido');
            ELSE
                PERFORM comprobar_permiso('editar_pedido');
            END IF;
        ELSIF OLD.id_cliente <> NEW.id_cliente OR OLD.fecha <> NEW.fecha THEN
            PERFORM comprobar_permiso('editar_pedido');
        END IF;
        RETURN NEW;
    END IF;

    PERFORM comprobar_permiso('eliminar_pedido');
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_pedidos_permisos
BEFORE INSERT OR UPDATE OR DELETE ON pedidos
FOR EACH ROW EXECUTE FUNCTION permisos_pedidos();


-- LÍNEAS (BEFORE): añadir una línea es crear pedido, cambiarla o borrarla es editar
CREATE FUNCTION permisos_lineas() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM comprobar_permiso('crear_pedido');
        RETURN NEW;
    END IF;

    PERFORM comprobar_permiso('editar_pedido');

    IF TG_OP = 'UPDATE' THEN
        RETURN NEW;
    END IF;
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_lineas_permisos
BEFORE INSERT OR UPDATE OR DELETE ON lineas_pedido
FOR EACH ROW EXECUTE FUNCTION permisos_lineas();
