-- Database generated with pgModeler (PostgreSQL Database Modeler).
-- pgModeler version: 0.9.4
-- PostgreSQL version: 13.0
-- Project Site: pgmodeler.io
-- Model Author: ---

-- Database creation must be performed outside a multi lined SQL file. 
-- These commands were put in this file only as a convenience.
-- 
-- object: new_database | type: DATABASE --
-- DROP DATABASE IF EXISTS new_database;
CREATE DATABASE new_database;
-- ddl-end --


-- object: public.clientes | type: TABLE --
-- DROP TABLE IF EXISTS public.clientes CASCADE;
CREATE TABLE public.clientes (
	id_cliente serial NOT NULL,
	nombre varchar(100) NOT NULL,
	email varchar(150) NOT NULL,
	telefono varchar(20),
	tipo varchar(20) NOT NULL,
	fecha_alta date NOT NULL DEFAULT current_date,
	CONSTRAINT uq_clientes_email UNIQUE (email),
	CONSTRAINT clientes_pk PRIMARY KEY (id_cliente)
);
-- ddl-end --
ALTER TABLE public.clientes OWNER TO postgres;
-- ddl-end --

-- object: public.modelos | type: TABLE --
-- DROP TABLE IF EXISTS public.modelos CASCADE;
CREATE TABLE public.modelos (
	id_modelo serial NOT NULL,
	codigo varchar(20) NOT NULL,
	nombre varchar(100) NOT NULL,
	categoria varchar(50) NOT NULL,
	precio_base numeric(8,2) NOT NULL,
	CONSTRAINT uq_modelos_codigo UNIQUE (codigo),
	CONSTRAINT ck_modelos_precio CHECK (precio_base > 0),
	CONSTRAINT modelos_pk PRIMARY KEY (id_modelo)
);
-- ddl-end --
ALTER TABLE public.modelos OWNER TO postgres;
-- ddl-end --

-- object: public.roles | type: TABLE --
-- DROP TABLE IF EXISTS public.roles CASCADE;
CREATE TABLE public.roles (
	id_rol serial NOT NULL,
	nombre varchar(30) NOT NULL,
	CONSTRAINT uq_roles_nombre UNIQUE (nombre),
	CONSTRAINT roles_pk PRIMARY KEY (id_rol)
);
-- ddl-end --
ALTER TABLE public.roles OWNER TO postgres;
-- ddl-end --

-- object: public.permisos | type: TABLE --
-- DROP TABLE IF EXISTS public.permisos CASCADE;
CREATE TABLE public.permisos (
	id_permiso serial NOT NULL,
	id_rol integer NOT NULL,
	operacion varchar(30) NOT NULL,
	permitido boolean NOT NULL,
	CONSTRAINT uq_permisos_rol_operacion UNIQUE (id_rol,operacion),
	CONSTRAINT permisos_pk PRIMARY KEY (id_permiso)
);
-- ddl-end --
ALTER TABLE public.permisos OWNER TO postgres;
-- ddl-end --

-- object: public.usuarios | type: TABLE --
-- DROP TABLE IF EXISTS public.usuarios CASCADE;
CREATE TABLE public.usuarios (
	id_usuario serial NOT NULL,
	username varchar(50) NOT NULL,
	password_hash varchar(100) NOT NULL,
	id_rol integer NOT NULL,
	activo boolean NOT NULL DEFAULT true,
	fecha_creacion timestamp(0) NOT NULL DEFAULT now(),
	CONSTRAINT uq_usuarios_username UNIQUE (username),
	CONSTRAINT usuarios_pk PRIMARY KEY (id_usuario)
);
-- ddl-end --
ALTER TABLE public.usuarios OWNER TO postgres;
-- ddl-end --

-- object: public.stock | type: TABLE --
-- DROP TABLE IF EXISTS public.stock CASCADE;
CREATE TABLE public.stock (
	id_stock serial NOT NULL,
	id_modelo integer NOT NULL,
	talla integer NOT NULL,
	stock_disponible integer NOT NULL DEFAULT 0,
	fecha_corte timestamp(0) NOT NULL DEFAULT now(),
	CONSTRAINT uq_stock_modelo_talla UNIQUE (id_modelo,talla),
	CONSTRAINT ck_stock_cantidad CHECK (stock_disponible >= 0),
	CONSTRAINT ck_stock_talla CHECK (talla BETWEEN 38 AND 46),
	CONSTRAINT stock_pk PRIMARY KEY (id_stock)
);
-- ddl-end --
ALTER TABLE public.stock OWNER TO postgres;
-- ddl-end --

-- object: public.pedidos | type: TABLE --
-- DROP TABLE IF EXISTS public.pedidos CASCADE;
CREATE TABLE public.pedidos (
	id_pedido serial NOT NULL,
	referencia varchar(10) GENERATED ALWAYS AS ('SO' || lpad(id_pedido::text, 3, '0')) STORED,
	id_cliente integer NOT NULL,
	fecha date NOT NULL DEFAULT current_date,
	estado varchar(20) NOT NULL DEFAULT 'pendiente',
	tipo varchar(20) NOT NULL DEFAULT 'estandar',
	total numeric(10,2) NOT NULL DEFAULT 0,
	creado_por integer,
	CONSTRAINT uq_pedidos_referencia UNIQUE (referencia),
	CONSTRAINT ck_pedidos_estado CHECK (estado IN ('pendiente', 'confirmado', 'entregado', 'cancelado')),
	CONSTRAINT ck_pedidos_tipo CHECK (tipo IN ('estandar', 'custom')),
	CONSTRAINT ck_pedidos_total CHECK (total >= 0),
	CONSTRAINT pedidos_pk PRIMARY KEY (id_pedido)
);
-- ddl-end --
ALTER TABLE public.pedidos OWNER TO postgres;
-- ddl-end --

-- object: public.lineas_pedido | type: TABLE --
-- DROP TABLE IF EXISTS public.lineas_pedido CASCADE;
CREATE TABLE public.lineas_pedido (
	id_linea serial NOT NULL,
	id_pedido integer NOT NULL,
	id_modelo integer NOT NULL,
	talla integer NOT NULL,
	cantidad integer NOT NULL,
	precio_unitario numeric(8,2) NOT NULL,
	id_personalizacion integer,
	CONSTRAINT ck_lineas_cantidad CHECK (cantidad > 0),
	CONSTRAINT ck_lineas_talla CHECK (talla BETWEEN 38 AND 46),
	CONSTRAINT ck_lineas_precio CHECK (precio_unitario >= 0),
	CONSTRAINT lineas_pedido_pk PRIMARY KEY (id_linea)
);
-- ddl-end --
ALTER TABLE public.lineas_pedido OWNER TO postgres;
-- ddl-end --

-- object: public.log_eventos | type: TABLE --
-- DROP TABLE IF EXISTS public.log_eventos CASCADE;
CREATE TABLE public.log_eventos (
	id_evento serial NOT NULL,
	fecha timestamp(0) NOT NULL DEFAULT now(),
	tabla varchar(50) NOT NULL,
	operacion varchar(10) NOT NULL,
	id_registro varchar(20) NOT NULL,
	id_usuario integer NOT NULL,
	resumen text NOT NULL,
	CONSTRAINT ck_log_operacion CHECK (operacion IN ('INSERT', 'UPDATE', 'DELETE')),
	CONSTRAINT log_eventos_pk PRIMARY KEY (id_evento)
);
-- ddl-end --
ALTER TABLE public.log_eventos OWNER TO postgres;
-- ddl-end --

-- object: public.colores_catalogo | type: TABLE --
-- DROP TABLE IF EXISTS public.colores_catalogo CASCADE;
CREATE TABLE public.colores_catalogo (
	id_color serial NOT NULL,
	id_modelo integer NOT NULL,
	codigo varchar(50) NOT NULL,
	nombre varchar(50) NOT NULL,
	orden integer NOT NULL DEFAULT 1,
	color_cuerpo varchar(20) NOT NULL,
	color_franja varchar(20) NOT NULL,
	color_puntera varchar(20) NOT NULL,
	color_talon varchar(20) NOT NULL,
	color_suela varchar(20) NOT NULL,
	color_cordones varchar(20) NOT NULL,
	color_detalle varchar(20) NOT NULL,
	activo boolean NOT NULL DEFAULT true,
	CONSTRAINT uq_colores_codigo UNIQUE (codigo),
	CONSTRAINT colores_catalogo_pk PRIMARY KEY (id_color)
);
-- ddl-end --
ALTER TABLE public.colores_catalogo OWNER TO postgres;
-- ddl-end --

-- object: public.pedidos_odoo | type: TABLE --
-- DROP TABLE IF EXISTS public.pedidos_odoo CASCADE;
CREATE TABLE public.pedidos_odoo (
	id_pedido integer NOT NULL,
	pedido_odoo varchar(20),
	id_odoo integer,
	estado varchar(10) NOT NULL,
	mensaje text,
	actualizado timestamp(0) NOT NULL DEFAULT now(),
	CONSTRAINT ck_odoo_estado CHECK (estado IN ('enviado', 'error')),
	CONSTRAINT pedidos_odoo_pk PRIMARY KEY (id_pedido)
);
-- ddl-end --
ALTER TABLE public.pedidos_odoo OWNER TO postgres;
-- ddl-end --

-- object: public.personalizaciones | type: TABLE --
-- DROP TABLE IF EXISTS public.personalizaciones CASCADE;
CREATE TABLE public.personalizaciones (
	id_personalizacion serial NOT NULL,
	color_cuerpo varchar(20) NOT NULL,
	color_franja varchar(20) NOT NULL,
	color_puntera varchar(20) NOT NULL,
	color_talon varchar(20) NOT NULL,
	color_suela varchar(20) NOT NULL,
	color_cordones varchar(20) NOT NULL,
	texto_suela varchar(12),
	CONSTRAINT personalizaciones_pk PRIMARY KEY (id_personalizacion)
);
-- ddl-end --
ALTER TABLE public.personalizaciones OWNER TO postgres;
-- ddl-end --

-- object: fk_permisos_roles | type: CONSTRAINT --
-- ALTER TABLE public.permisos DROP CONSTRAINT IF EXISTS fk_permisos_roles CASCADE;
ALTER TABLE public.permisos ADD CONSTRAINT fk_permisos_roles FOREIGN KEY (id_rol)
REFERENCES public.roles (id_rol) MATCH SIMPLE
ON DELETE NO ACTION ON UPDATE NO ACTION;
-- ddl-end --

-- object: fk_usuarios_roles | type: CONSTRAINT --
-- ALTER TABLE public.usuarios DROP CONSTRAINT IF EXISTS fk_usuarios_roles CASCADE;
ALTER TABLE public.usuarios ADD CONSTRAINT fk_usuarios_roles FOREIGN KEY (id_rol)
REFERENCES public.roles (id_rol) MATCH SIMPLE
ON DELETE NO ACTION ON UPDATE NO ACTION;
-- ddl-end --

-- object: fk_stock_modelos | type: CONSTRAINT --
-- ALTER TABLE public.stock DROP CONSTRAINT IF EXISTS fk_stock_modelos CASCADE;
ALTER TABLE public.stock ADD CONSTRAINT fk_stock_modelos FOREIGN KEY (id_modelo)
REFERENCES public.modelos (id_modelo) MATCH SIMPLE
ON DELETE NO ACTION ON UPDATE NO ACTION;
-- ddl-end --

-- object: fk_pedidos_clientes | type: CONSTRAINT --
-- ALTER TABLE public.pedidos DROP CONSTRAINT IF EXISTS fk_pedidos_clientes CASCADE;
ALTER TABLE public.pedidos ADD CONSTRAINT fk_pedidos_clientes FOREIGN KEY (id_cliente)
REFERENCES public.clientes (id_cliente) MATCH SIMPLE
ON DELETE NO ACTION ON UPDATE NO ACTION;
-- ddl-end --

-- object: fk_pedidos_usuarios | type: CONSTRAINT --
-- ALTER TABLE public.pedidos DROP CONSTRAINT IF EXISTS fk_pedidos_usuarios CASCADE;
ALTER TABLE public.pedidos ADD CONSTRAINT fk_pedidos_usuarios FOREIGN KEY (creado_por)
REFERENCES public.usuarios (id_usuario) MATCH SIMPLE
ON DELETE NO ACTION ON UPDATE NO ACTION;
-- ddl-end --

-- object: fk_lineas_pedidos | type: CONSTRAINT --
-- ALTER TABLE public.lineas_pedido DROP CONSTRAINT IF EXISTS fk_lineas_pedidos CASCADE;
ALTER TABLE public.lineas_pedido ADD CONSTRAINT fk_lineas_pedidos FOREIGN KEY (id_pedido)
REFERENCES public.pedidos (id_pedido) MATCH SIMPLE
ON DELETE NO ACTION ON UPDATE NO ACTION;
-- ddl-end --

-- object: fk_lineas_modelos | type: CONSTRAINT --
-- ALTER TABLE public.lineas_pedido DROP CONSTRAINT IF EXISTS fk_lineas_modelos CASCADE;
ALTER TABLE public.lineas_pedido ADD CONSTRAINT fk_lineas_modelos FOREIGN KEY (id_modelo)
REFERENCES public.modelos (id_modelo) MATCH SIMPLE
ON DELETE NO ACTION ON UPDATE NO ACTION;
-- ddl-end --

-- object: fk_lineas_personalizaciones | type: CONSTRAINT --
-- ALTER TABLE public.lineas_pedido DROP CONSTRAINT IF EXISTS fk_lineas_personalizaciones CASCADE;
ALTER TABLE public.lineas_pedido ADD CONSTRAINT fk_lineas_personalizaciones FOREIGN KEY (id_personalizacion)
REFERENCES public.personalizaciones (id_personalizacion) MATCH SIMPLE
ON DELETE NO ACTION ON UPDATE NO ACTION;
-- ddl-end --

-- object: fk_log_usuarios | type: CONSTRAINT --
-- ALTER TABLE public.log_eventos DROP CONSTRAINT IF EXISTS fk_log_usuarios CASCADE;
ALTER TABLE public.log_eventos ADD CONSTRAINT fk_log_usuarios FOREIGN KEY (id_usuario)
REFERENCES public.usuarios (id_usuario) MATCH SIMPLE
ON DELETE NO ACTION ON UPDATE NO ACTION;
-- ddl-end --

-- object: fk_colores_modelos | type: CONSTRAINT --
-- ALTER TABLE public.colores_catalogo DROP CONSTRAINT IF EXISTS fk_colores_modelos CASCADE;
ALTER TABLE public.colores_catalogo ADD CONSTRAINT fk_colores_modelos FOREIGN KEY (id_modelo)
REFERENCES public.modelos (id_modelo) MATCH SIMPLE
ON DELETE NO ACTION ON UPDATE NO ACTION;
-- ddl-end --

-- object: fk_odoo_pedidos | type: CONSTRAINT --
-- ALTER TABLE public.pedidos_odoo DROP CONSTRAINT IF EXISTS fk_odoo_pedidos CASCADE;
ALTER TABLE public.pedidos_odoo ADD CONSTRAINT fk_odoo_pedidos FOREIGN KEY (id_pedido)
REFERENCES public.pedidos (id_pedido) MATCH SIMPLE
ON DELETE NO ACTION ON UPDATE NO ACTION;
-- ddl-end --


