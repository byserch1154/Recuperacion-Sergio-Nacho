# SPEAKE - Recuperacion Acceso a Datos y Python

Proyecto de Sergio Sierra y Nacho Garcia (2 DAM). Es una fabrica de zapatillas personalizadas: la web recoge los pedidos, se guardan en PostgreSQL y con Python se analizan los datos.

## Carpetas

- acesso-a-datos/base-de-datos: scripts SQL de la base speake_rec (tablas, datos, usuarios, triggers, permisos y consultas) y el modelo E-R.
- acesso-a-datos/backend: servidor con Node.js y Express, la web y el panel de gestion. Explicado en su README.
- python: pipeline, analiticas, informes y dashboard con Streamlit. Explicado en su README.
- memoria: las dos memorias en PDF.

## Orden para ponerlo en marcha

1. Crear la base speake_rec y ejecutar los scripts SQL (el orden esta en el README del backend).
2. Arrancar el backend con npm start y abrir la web en http://localhost:3000.
3. Desde el panel de gestion, exportar los csv para Python.
4. En la carpeta python, ejecutar py main.py y despues py -m streamlit run app_dashboard.py.
