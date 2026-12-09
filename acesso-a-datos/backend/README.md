# Backend Express · conexión web ↔ PostgreSQL (Acceso a Datos)

Servidor **Node.js + Express** que conecta la web corporativa con la base de datos PostgreSQL del proyecto
(la crean los scripts de `../base-de-datos/`). Sustituye a la interfaz Java/JDBC del enunciado de Acceso a Datos: la persistencia, los triggers,
los permisos y la auditoría siguen estando **dentro de PostgreSQL**; el backend solo propaga la identidad del usuario y
presenta los resultados.

```
Navegador ── web (estaticos/sitio) ────► POST /api/solicitudes ─┐
Navegador ── panel /gestion (login) ───► /api/pedidos, ...  ─────┤  driver pg (consultas parametrizadas)
                                                                 ▼
                         PostgreSQL: triggers (importes, stock, auditoría) + permisos por rol
                                                                 │
              logs/actividad_sneaker.txt · data/usuarios_sneaker.json · data/export/*.csv (PSP + Python)
```

## Puesta en marcha
Requisitos: Node.js 18+ y PostgreSQL 14+ en marcha.

**1. Crear la base `speake_rec`** con los scripts de `../base-de-datos/`, en este orden:

```bash
createdb -h 127.0.0.1 -U postgres speake_rec
cd acesso-a-datos/base-de-datos
for f in 01_tablas 02_datos 04_usuarios 05_triggers 08_permisos; do
  grep -v 'CREATE DATABASE new_database' "$f.sql" |
    psql -h 127.0.0.1 -U postgres -d speake_rec -v ON_ERROR_STOP=1 || break
done
```

El `grep` descarta la línea `CREATE DATABASE new_database;` que lleva `01_tablas.sql`: el fichero no se
toca. `03_consultas`, `07_ficha_fabricacion` y `09_exportar_csv` son solo consultas y no hacen falta para
montar la base. `06_pruebas.sql` tampoco se ejecuta: son pruebas manuales y la primera (prueba A)
termina en `COMMIT`, así que deja un pedido confirmado y el stock descontado.

Si `psql` no está en el PATH (Windows), usa la ruta completa
(`"C:\Program Files\PostgreSQL\18\bin\psql.exe"`).

**2. Arrancar el servidor**

```bash
cd acesso-a-datos/backend
cp .env.example .env      # en cmd: copy .env.example .env
# editar .env solo si tu PostgreSQL pide contraseña (con «trust» local se deja vacía)
npm install
npm start
```

- Web: <http://localhost:3000/> (la misma web de Lenguaje de Marcas, copiada en `estaticos/sitio`)
- Panel de gestión: <http://localhost:3000/gestion/>
- Pruebas: `npm test` en otra terminal, con el servidor arrancado y la base recién cargada. Si cambias el
  puerto, indícalo con `API=http://127.0.0.1:PUERTO/api npm test`.
- `logs/`, `data/export/` y `data/usuarios_sneaker.json` se crean solos; no están en el repositorio.

Usuarios ficticios: `admin / Admin#2026` · `comercial1 / Comercial#2026` · `almacen1 / Almacen#2026`
(contraseñas guardadas con bcrypt en la BD; cambiarlas desde el panel si se desea).

## Ficheros
| Fichero | Qué hace |
|---|---|
| `src/server.js` | Arranque, cabeceras de seguridad, sirve la web y el panel |
| `src/db.js` | Pool de conexiones y `comoUsuario()`: transacción + `set_config('app.id_usuario', id, true)` |
| `src/auth.js` | Login con `crypt()` (la contraseña se compara en PostgreSQL) y token de sesión aleatorio |
| `src/routes/publico.js` | Catálogo, stock por talla, opciones y presupuesto del configurador y **solicitudes de la web** |
| `src/routes/gestion.js` | Consultas con filtros, alta, confirmar/cancelar/entregar, indicadores, auditoría, usuarios, exportaciones |
| `src/actividad.js` | Log externo `actividad_sneaker.txt` (append, UTF-8) |
| `src/exportaciones.js` | CSV (contrato con PSP/Python y CSV filtrado) y `usuarios_sneaker.json` con escritura segura |
| `src/errores.js` | Traduce los errores de PostgreSQL a mensajes comprensibles |
| `src/odoo.js` | Cliente de la API de Odoo (JSON-RPC): busca/crea el cliente y crea el pedido de venta |
| `panel/` | Interfaz de gestión (HTML + CSS + JS sin librerías) |
| `estaticos/sitio/` | Web corporativa servida en `/` (copia, no se edita aquí) |
| `test/api.test.js` | 9 pruebas de extremo a extremo |
| `test/odoo.test.js` | 6 pruebas de la integración con un Odoo simulado (`npm run test:odoo`) |

Los scripts SQL que construyen la base son los de `../base-de-datos/` (los hizo Sergio, no se tocan). El
backend usa **ese** esquema: sus funciones `usuario_actual()` y `comprobar_permiso()`, sus triggers de
stock, total y auditoría sobre `log_eventos`, y la tabla `personalizaciones` para los colores. No hay
vistas: las consultas de exportación están en `src/exportaciones.js`, copiadas de `09_exportar_csv.sql` y
`07_ficha_fabricacion.sql`. El precio de cada línea lo calcula el backend (base + 15 de personalización +
5 de texto), porque este esquema no tiene trigger de precio.

## API
| Método y ruta | Permiso (en PostgreSQL) | Descripción |
|---|---|---|
| `GET /api/modelos` · `GET /api/modelos/:codigo/stock` | público | Catálogo y existencias por talla |
| `GET /api/colores` | público | Colores de catálogo de cada modelo (los muestra la ficha de producto) |
| `GET /api/catalogo/opciones` · `POST /api/presupuesto` | público | Tallas, partes y paleta del configurador; precio orientativo (base + 15 de personalización + 5 de texto) |
| `POST /api/solicitudes` | `crear_pedido` (lo firma `WEB_USUARIO`) | Cliente (por email, sin duplicar) + pedido **pendiente** + líneas, en UNA transacción |
| `POST /api/login` · `POST /api/logout` · `GET /api/me` | – | Sesión |
| `GET /api/pedidos?cliente&modelo&estado&desde&hasta` | `consultar_pedidos` | Botón «Buscar / Consultar» (filtros vacíos no restringen) |
| `GET /api/pedidos/export.csv?...` | `consultar_pedidos` | CSV con exactamente las filas de la tabla |
| `GET /api/pedidos/:ref` | `consultar_pedidos` | Cabecera + líneas |
| `POST /api/pedidos` | `crear_pedido` + `editar_pedido` | Alta desde el panel |
| `PATCH /api/pedidos/:ref/estado` | `confirmar_/cancelar_/entregar_pedido` | El stock lo mueve el trigger |
| `GET /api/indicadores` | `consultar_pedidos` | Panel de indicadores, modelos y tallas |
| `GET /api/stock-bajo?umbral=5` | `consultar_stock` | Variantes bajo el umbral |
| `GET /api/auditoria` | `ver_auditoria` | `log_eventos` con usuario y fecha |
| `GET/POST /api/usuarios` · `PATCH /api/usuarios/:id` | `gestionar_usuarios` | Alta, activar/desactivar, cambiar rol (regenera el JSON) |
| `POST /api/usuarios/exportar-json` | `exportar_usuarios` | `usuarios_sneaker.json` |
| `POST /api/exportar-contrato` | `consultar_pedidos` | CSV para PSP y Python en `data/export/` |
| `POST /api/pedidos/:ref/odoo` | `confirmar_pedido` | Reenvía a Odoo un pedido confirmado (si antes falló) |
| `GET /api/odoo/estado` | sesión | ¿Integración configurada? ¿Odoo responde? (sin datos sensibles) |

## Cómo se cumplen los requisitos de Acceso a Datos (versión web, sin JDBC)
- **Consultas parametrizadas**: todas con `$1, $2…` (equivalente a `PreparedStatement`); nunca se concatena un valor.
- **Transacciones**: cabecera + líneas en una misma transacción; si una línea falla, `ROLLBACK` de todo.
- **Cierre de recursos**: cada conexión se devuelve al pool en un `finally`.
- **Credenciales fuera del código**: `.env` (no se sube a Git; se entrega `.env.example`).
- **Identidad hasta PostgreSQL**: `set_config('app.id_usuario', id, true)` al inicio de cada transacción. El `true` hace
  que el valor muera con la transacción (seguro con el pool). Los triggers lo leen con `usuario_actual()` y lo escriben
  en `log_eventos`. Las solicitudes de la web quedan auditadas con el usuario de `WEB_USUARIO`.
- **Permisos de verdad**: el panel oculta botones por comodidad, pero la API llama a funciones que ejecutan
  `comprobar_permiso()`. Un `curl` directo con un rol sin permiso recibe 403 y no cambia nada (probado en `npm test`).
- **Automatizaciones en la BD**: el backend nunca actualiza totales, stock ni auditoría; lo hacen los triggers.
- **Log TXT**: una línea por login, búsqueda, limpiar filtros, alta, cambio de estado, exportación o intento denegado,
  con fecha/hora, usuario, rol, acción, resultado (`correcto`, `vacio`, `rechazado`, `error`), filtros sin datos
  sensibles y nº de filas. Se escribe **después** del COMMIT/ROLLBACK, así nunca marca como correcto algo deshecho.
- **JSON de usuarios**: sin contraseñas ni hashes; se regenera tras cada cambio confirmado de usuarios, leyendo en
  otra transacción el estado ya confirmado; escritura en temporal + `rename` (nunca queda a medias).
- **CSV**: UTF-8 con cabecera; el filtrado coincide fila a fila con la tabla; el contrato se exporta en una única
  instantánea `REPEATABLE READ` para que los 7 ficheros sean coherentes entre sí.

## Colores de catálogo
Cada modelo se vende en 3 combinaciones de color definidas por la marca (`colores_catalogo`, 18 filas).
En la ficha de producto se elige el color, la foto cambia a esa combinación y «Comprar este color»
lleva al formulario con todo rellenado. Las fotos están en `estaticos/sitio/img/colores/<codigo>.jpg`.

`lineas_pedido` **no tiene columna de color**: solo guarda `id_personalizacion`. Por eso el backend copia
los 6 colores del catálogo a `personalizaciones` al crear el pedido, y para Odoo recupera el nombre del
color comparando esos 6 valores con los de `colores_catalogo` del mismo modelo. Lo que distingue un pedido
de otro es `pedidos.tipo`, no la línea.

| | Color de catálogo | Personalizado (configurador) |
|---|---|---|
| `pedidos.tipo` | estandar | custom |
| Línea | 6 colores copiados del catálogo en `personalizaciones` | 6 colores elegidos en `personalizaciones` |
| Precio | base del modelo | base + 15 € (+5 € con texto) |
| En Odoo | producto «SPEAKE Pulse», «Color: Negro / Naranja» en la descripción | producto «SPEAKE Pulse Custom» (MTO) |

El esquema del proyecto no trae restricciones ni triggers para esto, así que la comprobación de que el
color existe, es del modelo y está activo la hace la API (`GET /api/colores` solo devuelve los activos).
Los 18 colores **no vienen** en los scripts de `../base-de-datos/`: hay que cargarlos una vez con el INSERT
del apéndice A de `../INFORME-BACKEND.md`; sin ellos `/api/colores` devuelve vacío.

## Integración con Odoo
Odoo es el núcleo del negocio y tiene **su propia base de datos**, que gestiona con su ORM. Por eso no se
escribe en sus tablas ni se usan triggers sobre ella: el backend llama a la **API externa de Odoo**
(JSON-RPC), igual que haría un usuario desde la pantalla de Ventas, y Odoo aplica sus propias reglas.

```
Web ──► Express ──► PostgreSQL speake_rec ──(confirmar en el panel)──► API de Odoo ──► Pedido de venta S000xx
                       (triggers, permisos,                          (busca/crea el     · Ref. cliente = SO0xx
                        stock, auditoría)                             cliente por email)  · fabricación MTO
```

1. La tabla `pedidos_odoo` la crea `01_tablas.sql`, así que ya está al montar la base.
2. Cargar en Odoo los productos con tallas con el script de carga del módulo de Odoo.
3. Rellenar en `.env` `ODOO_URL`, `ODOO_DB`, `ODOO_USER` y `ODOO_PASSWORD` (mejor una clave API:
   Odoo → Mi perfil → Seguridad de la cuenta → Nueva clave API). Reiniciar `npm start`.
4. En el panel aparece «Odoo: conectado a …». Al **confirmar** un pedido se crea en Odoo con la
   Referencia del cliente = referencia de speake_rec, y la columna Odoo muestra su número (S000xx).

Comportamiento ante fallos:
- Si Odoo no responde, el pedido **sigue confirmado en speake_rec** (stock y auditoría correctos), la columna
  Odoo muestra «error» y el botón «Reenviar a Odoo» lo vuelve a intentar.
- Reenviar no duplica: si ya existe en Odoo un pedido con esa referencia, se reutiliza.
- Solo se envían pedidos en estado `confirmado`, y solo quien tiene el permiso `confirmar_pedido`
  (lo comprueba PostgreSQL con `comprobar_permiso('confirmar_pedido')`).
- Cada envío queda en `pedidos_odoo` y en el TXT (`accion=enviar_odoo`).
- **IVA:** speake_rec guarda los importes sin IVA (como en el contrato de datos con Python). Odoo aplica
  el impuesto de venta del 21 %, por eso SO003 vale 5.160 € en speake_rec y 6.243,60 € en Odoo
  (5.160 × 1,21). El precio unitario de cada línea es el mismo en los dos sistemas.

Para ver en pgAdmin qué pedido de Odoo corresponde a cada uno (el esquema no tiene vistas, así que es un
JOIN):
```sql
SELECT p.referencia, p.estado, p.total, o.pedido_odoo, o.estado AS estado_odoo, o.actualizado
  FROM pedidos p JOIN pedidos_odoo o USING (id_pedido)
 ORDER BY o.actualizado DESC;
```

## Pruebas (`npm test`)
| Prueba | Qué comprueba |
|---|---|
| Login | acceso por rol; contraseña errónea y usuario inexistente rechazados |
| A + C | solicitud web → pedido custom pendiente con total calculado por trigger → confirmar descuenta stock → auditoría con usuario → cancelar devuelve stock |
| B | confirmar sin stock: 409, ni la talla con stock se descuenta, el pedido sigue pendiente |
| Permisos | Almacén no puede crear pedidos, Comercial no ve auditoría ni exporta usuarios, sin token = 401 |
| E/F/G | sin filtros, filtros combinados, sin coincidencias y limpiar; 4 líneas nuevas en el TXT al instante y sin contraseñas |
| H/J | indicadores coherentes (suma de estados = total) y CSV filtrado = filas de la tabla |
| I | crear y desactivar usuario actualiza el JSON sin perder los demás; duplicado rechazado |
| Validación | datos incorrectos de la web no crean nada |
| Contrato | exportación de los 7 CSV para PSP y Python |

## Pruebas de Odoo (`npm run test:odoo`)
No necesitan la máquina virtual: levantan un Odoo simulado y un backend propio en otro puerto.

| Prueba | Qué comprueba |
|---|---|
| O1 | el panel ve Odoo conectado y nunca recibe la contraseña |
| O2 | confirmar un pedido web crea en Odoo el cliente y el pedido de venta (variante por talla, colores en la descripción) y lo confirma |
| O3 | reenviar no duplica el pedido en Odoo |
| O4 | con Odoo caído la confirmación se mantiene, queda «error» y el reenvío posterior funciona |
| O5 | no se envían pedidos pendientes y Almacén no tiene permiso |
| O6 | un pedido con color de catálogo llega como producto estándar, a precio base y con su color |

Al terminar, las pruebas cancelan los pedidos que han confirmado, así el stock vuelve a su valor.
