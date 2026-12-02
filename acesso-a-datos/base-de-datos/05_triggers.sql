-- triggers del total del pedido el stock y la auditoría
-- antes de trabajar hay que decir qué usuario somos con SET app.id_usuario


-- 1 total del pedido
-- salta después de cambiar lineas_pedido y actualiza el total en pedidos
-- el total se calcula entero con SUM y así nunca se suma dos veces

CREATE FUNCTION recalcular_total() RETURNS trigger AS $$
DECLARE
    v_pedido integer;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_pedido := OLD.id_pedido;
    ELSE
        v_pedido := NEW.id_pedido;
    END IF;

    UPDATE pedidos
    SET total = (SELECT COALESCE(SUM(cantidad * precio_unitario), 0)
                 FROM lineas_pedido
                 WHERE id_pedido = v_pedido)
    WHERE id_pedido = v_pedido;

    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_lineas_total
AFTER INSERT OR UPDATE OR DELETE ON lineas_pedido
FOR EACH ROW EXECUTE FUNCTION recalcular_total();


-- 2 stock
-- salta antes de cambiar el estado de un pedido y modifica stock
-- al confirmar resta los pares de cada línea
-- al cancelar un pedido confirmado los devuelve
-- si no hay stock suficiente da error y no se cambia nada

CREATE FUNCTION mover_stock() RETURNS trigger AS $$
DECLARE
    l RECORD;
    v_stock integer;
BEGIN
    IF OLD.estado = 'pendiente' AND NEW.estado = 'confirmado' THEN
        FOR l IN SELECT id_modelo, talla, cantidad FROM lineas_pedido WHERE id_pedido = NEW.id_pedido LOOP
            SELECT stock_disponible INTO v_stock
            FROM stock
            WHERE id_modelo = l.id_modelo AND talla = l.talla;

            IF v_stock IS NULL OR v_stock < l.cantidad THEN
                RAISE EXCEPTION 'No hay stock suficiente del modelo % en la talla %', l.id_modelo, l.talla;
            END IF;

            UPDATE stock
            SET stock_disponible = stock_disponible - l.cantidad
            WHERE id_modelo = l.id_modelo AND talla = l.talla;
        END LOOP;
    END IF;

    IF OLD.estado = 'confirmado' AND NEW.estado = 'cancelado' THEN
        FOR l IN SELECT id_modelo, talla, cantidad FROM lineas_pedido WHERE id_pedido = NEW.id_pedido LOOP
            UPDATE stock
            SET stock_disponible = stock_disponible + l.cantidad
            WHERE id_modelo = l.id_modelo AND talla = l.talla;
        END LOOP;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_pedidos_stock
BEFORE UPDATE OF estado ON pedidos
FOR EACH ROW EXECUTE FUNCTION mover_stock();


-- 3 auditoría
-- saltan después de cambiar pedidos o lineas_pedido y solo escriben en log_eventos
-- el usuario sale de app.id_usuario y si no se ha puesto da error
-- va dentro de la misma transacción y si hay ROLLBACK el log también se deshace

CREATE FUNCTION usuario_actual() RETURNS integer AS $$
DECLARE
    v_usuario integer;
BEGIN
    v_usuario := NULLIF(current_setting('app.id_usuario', true), '')::integer;

    IF v_usuario IS NULL THEN
        RAISE EXCEPTION 'Falta indicar el usuario con SET app.id_usuario';
    END IF;

    RETURN v_usuario;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION auditar_pedidos() RETURNS trigger AS $$
DECLARE
    v_resumen text;
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO log_eventos (tabla, operacion, id_registro, id_usuario, resumen)
        VALUES ('pedidos', 'INSERT', NEW.id_pedido, usuario_actual(),
                'nuevo pedido del cliente ' || NEW.id_cliente);
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        -- solo se apunta si cambia el estado o el total
        IF OLD.estado <> NEW.estado THEN
            v_resumen := 'estado: ' || OLD.estado || ' -> ' || NEW.estado;
        ELSIF OLD.total <> NEW.total THEN
            v_resumen := 'total: ' || OLD.total || ' -> ' || NEW.total;
        END IF;

        IF v_resumen IS NOT NULL THEN
            INSERT INTO log_eventos (tabla, operacion, id_registro, id_usuario, resumen)
            VALUES ('pedidos', 'UPDATE', NEW.id_pedido, usuario_actual(), v_resumen);
        END IF;
        RETURN NEW;
    END IF;

    INSERT INTO log_eventos (tabla, operacion, id_registro, id_usuario, resumen)
    VALUES ('pedidos', 'DELETE', OLD.id_pedido, usuario_actual(),
            'pedido borrado del cliente ' || OLD.id_cliente);
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_pedidos_auditoria
AFTER INSERT OR UPDATE OR DELETE ON pedidos
FOR EACH ROW EXECUTE FUNCTION auditar_pedidos();

CREATE FUNCTION auditar_lineas() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO log_eventos (tabla, operacion, id_registro, id_usuario, resumen)
        VALUES ('lineas_pedido', 'INSERT', NEW.id_linea, usuario_actual(),
                'pedido ' || NEW.id_pedido || ': modelo ' || NEW.id_modelo ||
                ', talla ' || NEW.talla || ', ' || NEW.cantidad || ' pares');
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        INSERT INTO log_eventos (tabla, operacion, id_registro, id_usuario, resumen)
        VALUES ('lineas_pedido', 'UPDATE', NEW.id_linea, usuario_actual(),
                'pedido ' || NEW.id_pedido || ': cantidad ' || OLD.cantidad || ' -> ' || NEW.cantidad);
        RETURN NEW;
    END IF;

    INSERT INTO log_eventos (tabla, operacion, id_registro, id_usuario, resumen)
    VALUES ('lineas_pedido', 'DELETE', OLD.id_linea, usuario_actual(),
            'pedido ' || OLD.id_pedido || ': línea borrada');
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_lineas_auditoria
AFTER INSERT OR UPDATE OR DELETE ON lineas_pedido
FOR EACH ROW EXECUTE FUNCTION auditar_lineas();


-- 4 solo se tocan las líneas de pedidos pendientes
-- salta antes de añadir cambiar o borrar una línea
-- si el pedido ya está confirmado el stock ya se restó y cambiar la línea lo descuadraría

CREATE FUNCTION solo_pedidos_pendientes() RETURNS trigger AS $$
DECLARE
    v_pedido integer;
    v_estado varchar;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_pedido := OLD.id_pedido;
    ELSE
        v_pedido := NEW.id_pedido;
    END IF;

    SELECT estado INTO v_estado FROM pedidos WHERE id_pedido = v_pedido;

    IF v_estado <> 'pendiente' THEN
        RAISE EXCEPTION 'Solo se pueden cambiar las líneas de un pedido pendiente';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_lineas_pendiente
BEFORE INSERT OR UPDATE OR DELETE ON lineas_pedido
FOR EACH ROW EXECUTE FUNCTION solo_pedidos_pendientes();
