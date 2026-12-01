-- SPEAKE - Acceso a Datos
-- 01_tablas.sql: creacion de las tablas a partir del modelo E-R de pgModeler (speake.dbm)
-- Se ejecuta en la base speake_rec (creada antes en pgAdmin)
-- Orden: primero las tablas que no dependen de nadie y luego las que tienen FK

-- ---------- usuarios y permisos ----------

CREATE TABLE roles (
    id_rol  serial      NOT NULL,
    nombre  varchar(30) NOT NULL,
    CONSTRAINT roles_pk PRIMARY KEY (id_rol),
    CONSTRAINT uq_roles_nombre UNIQUE (nombre)
);

CREATE TABLE permisos (
    id_permiso  serial      NOT NULL,
    id_rol      integer     NOT NULL,
    operacion   varchar(30) NOT NULL,
    permitido   boolean     NOT NULL,
    CONSTRAINT permisos_pk PRIMARY KEY (id_permiso),
    CONSTRAINT uq_permisos_rol_operacion UNIQUE (id_rol, operacion),
    CONSTRAINT fk_permisos_roles FOREIGN KEY (id_rol) REFERENCES roles (id_rol)
);

CREATE TABLE usuarios (
    id_usuario      serial       NOT NULL,
    username        varchar(50)  NOT NULL,
    password_hash   varchar(100) NOT NULL,
    id_rol          integer      NOT NULL,
    activo          boolean      NOT NULL DEFAULT true,
    fecha_creacion  timestamp    NOT NULL DEFAULT now(),
    CONSTRAINT usuarios_pk PRIMARY KEY (id_usuario),
    CONSTRAINT uq_usuarios_username UNIQUE (username),
    CONSTRAINT fk_usuarios_roles FOREIGN KEY (id_rol) REFERENCES roles (id_rol)
);

-- ---------- clientes y catalogo ----------

CREATE TABLE clientes (
    id_cliente  serial       NOT NULL,
    nombre      varchar(100) NOT NULL,
    email       varchar(150) NOT NULL,
    telefono    varchar(20),
    tipo        varchar(20)  NOT NULL,
    fecha_alta  date         NOT NULL DEFAULT current_date,
    CONSTRAINT clientes_pk PRIMARY KEY (id_cliente),
    CONSTRAINT uq_clientes_email UNIQUE (email)
);

CREATE TABLE modelos (
    id_modelo    serial       NOT NULL,
    codigo       varchar(20)  NOT NULL,
    nombre       varchar(100) NOT NULL,
    categoria    varchar(50)  NOT NULL,
    precio_base  numeric(8,2) NOT NULL,
    CONSTRAINT modelos_pk PRIMARY KEY (id_modelo),
    CONSTRAINT uq_modelos_codigo UNIQUE (codigo),
    CONSTRAINT ck_modelos_precio CHECK (precio_base > 0)
);

CREATE TABLE stock (
    id_stock          serial    NOT NULL,
    id_modelo         integer   NOT NULL,
    talla             integer   NOT NULL,
    stock_disponible  integer   NOT NULL DEFAULT 0,
    fecha_corte       timestamp NOT NULL DEFAULT now(),
    CONSTRAINT stock_pk PRIMARY KEY (id_stock),
    CONSTRAINT uq_stock_modelo_talla UNIQUE (id_modelo, talla),
    CONSTRAINT ck_stock_cantidad CHECK (stock_disponible >= 0),
    CONSTRAINT ck_stock_talla CHECK (talla BETWEEN 38 AND 46),
    CONSTRAINT fk_stock_modelos FOREIGN KEY (id_modelo) REFERENCES modelos (id_modelo)
);

CREATE TABLE colores_catalogo (
    id_color        serial      NOT NULL,
    id_modelo       integer     NOT NULL,
    codigo          varchar(50) NOT NULL,
    nombre          varchar(50) NOT NULL,
    orden           integer     NOT NULL DEFAULT 1,
    color_cuerpo    varchar(20) NOT NULL,
    color_franja    varchar(20) NOT NULL,
    color_puntera   varchar(20) NOT NULL,
    color_talon     varchar(20) NOT NULL,
    color_suela     varchar(20) NOT NULL,
    color_cordones  varchar(20) NOT NULL,
    color_detalle   varchar(20) NOT NULL,
    activo          boolean     NOT NULL DEFAULT true,
    CONSTRAINT colores_catalogo_pk PRIMARY KEY (id_color),
    CONSTRAINT uq_colores_codigo UNIQUE (codigo),
    CONSTRAINT fk_colores_modelos FOREIGN KEY (id_modelo) REFERENCES modelos (id_modelo)
);

-- ---------- pedidos ----------

CREATE TABLE pedidos (
    id_pedido   serial        NOT NULL,
    -- la referencia se calcula sola: SO001, SO002...
    referencia  varchar(10)   GENERATED ALWAYS AS ('SO' || lpad(id_pedido::text, 3, '0')) STORED,
    id_cliente  integer       NOT NULL,
    fecha       date          NOT NULL DEFAULT current_date,
    estado      varchar(20)   NOT NULL DEFAULT 'pendiente',
    tipo        varchar(20)   NOT NULL DEFAULT 'estandar',
    total       numeric(10,2) NOT NULL DEFAULT 0,
    creado_por  integer,
    CONSTRAINT pedidos_pk PRIMARY KEY (id_pedido),
    CONSTRAINT uq_pedidos_referencia UNIQUE (referencia),
    CONSTRAINT ck_pedidos_estado CHECK (estado IN ('pendiente', 'confirmado', 'entregado', 'cancelado')),
    CONSTRAINT ck_pedidos_tipo CHECK (tipo IN ('estandar', 'custom')),
    CONSTRAINT ck_pedidos_total CHECK (total >= 0),
    CONSTRAINT fk_pedidos_clientes FOREIGN KEY (id_cliente) REFERENCES clientes (id_cliente),
    CONSTRAINT fk_pedidos_usuarios FOREIGN KEY (creado_por) REFERENCES usuarios (id_usuario)
);

CREATE TABLE lineas_pedido (
    id_linea         serial       NOT NULL,
    id_pedido        integer      NOT NULL,
    id_modelo        integer      NOT NULL,
    talla            integer      NOT NULL,
    cantidad         integer      NOT NULL,
    precio_unitario  numeric(8,2) NOT NULL,
    -- los colores solo se rellenan si la zapatilla es personalizada
    color_cuerpo     varchar(20),
    color_franja     varchar(20),
    color_puntera    varchar(20),
    color_talon      varchar(20),
    color_suela      varchar(20),
    color_cordones   varchar(20),
    texto_suela      varchar(12),
    CONSTRAINT lineas_pedido_pk PRIMARY KEY (id_linea),
    CONSTRAINT ck_lineas_cantidad CHECK (cantidad > 0),
    CONSTRAINT ck_lineas_talla CHECK (talla BETWEEN 38 AND 46),
    CONSTRAINT ck_lineas_precio CHECK (precio_unitario >= 0),
    CONSTRAINT fk_lineas_pedidos FOREIGN KEY (id_pedido) REFERENCES pedidos (id_pedido),
    CONSTRAINT fk_lineas_modelos FOREIGN KEY (id_modelo) REFERENCES modelos (id_modelo)
);

CREATE TABLE pedidos_odoo (
    id_pedido    integer     NOT NULL,
    pedido_odoo  varchar(20),
    id_odoo      integer,
    estado       varchar(10) NOT NULL,
    mensaje      text,
    actualizado  timestamp   NOT NULL DEFAULT now(),
    CONSTRAINT pedidos_odoo_pk PRIMARY KEY (id_pedido),
    CONSTRAINT ck_odoo_estado CHECK (estado IN ('enviado', 'error')),
    CONSTRAINT fk_odoo_pedidos FOREIGN KEY (id_pedido) REFERENCES pedidos (id_pedido)
);

-- ---------- auditoria ----------

CREATE TABLE log_eventos (
    id_evento    serial      NOT NULL,
    fecha        timestamp   NOT NULL DEFAULT now(),
    tabla        varchar(50) NOT NULL,
    operacion    varchar(10) NOT NULL,
    id_registro  varchar(20) NOT NULL,
    id_usuario   integer     NOT NULL,
    resumen      text        NOT NULL,
    CONSTRAINT log_eventos_pk PRIMARY KEY (id_evento),
    CONSTRAINT ck_log_operacion CHECK (operacion IN ('INSERT', 'UPDATE', 'DELETE')),
    CONSTRAINT fk_log_usuarios FOREIGN KEY (id_usuario) REFERENCES usuarios (id_usuario)
);
