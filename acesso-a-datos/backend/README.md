# Backend

Servidor con Node.js y Express que conecta la web con la base de datos speake_rec de PostgreSQL.

## Base de datos

Crear la base speake_rec en pgAdmin y ejecutar los scripts de la carpeta base-de-datos en este orden:

- 01_tablas (quitando la linea CREATE DATABASE)
- 02_datos
- 04_usuarios
- 05_triggers
- 08_permisos
- 10_colores_backend

## Arrancar

Copiar .env.example a .env y poner la contraseña de postgres.

```
npm install
npm start
```

Web: http://localhost:3000

Panel: http://localhost:3000/gestion

Usuarios del panel:

- admin / Admin#2026
- comercial1 / Comercial#2026
- almacen1 / Almacen#2026

## Carpetas

- src: el servidor, la conexion con la base y las rutas
- panel: el panel de gestion
- estaticos/sitio: la web
- test: pruebas

## Pruebas

Con el servidor arrancado:

```
npm test
npm run test:odoo
```

## Odoo

Es opcional. Si se rellenan los datos de Odoo en el .env al confirmar un pedido tambien se crea en Odoo.
