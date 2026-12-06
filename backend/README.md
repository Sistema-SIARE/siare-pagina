# Backend SIARE — pasos 1 a 5

Implementados los primeros cinco pasos de `plan-backend.md`: tipos de dominio, store
JSON, repositorios, seed, API HTTP, autenticación, permisos por rol, perfil institucional
y gestión administrativa de usuarios, recursos, categorías e imágenes, disponibilidad
y reservas de espacios.
El proyecto recibido es una demo HTML/JavaScript/Python; no contiene el backend
Express ni la base React que los planes dan por existentes.

## Uso

Requiere Node.js 22.9 o posterior y npm. Desde esta carpeta:

```powershell
npm ci
npm test
npm run seed
```

`npm run seed` compila TypeScript y crea las siete colecciones en `data/`.
Agrega ocho categorías, tres espacios y tres tipos de equipo: cinco proyectores,
tres bocinas y cuatro micrófonos. Repetirlo no duplica registros ni restablece
existencias, estados o nombres modificados. No genera reservas ni préstamos falsos.

`DATA_DIR` permite elegir otra carpeta. Las rutas relativas se resuelven desde
`backend/`, incluso si se ejecuta el código compilado desde otro directorio.
Los JSON de ejecución, credenciales y archivos compilados quedan fuera de Git.
No hay SQL ni librerías de base de datos.

## Perfiles opcionales de ejemplo

Sin configuración de Auth, el seed funciona sin red y deja `usuarios.json` vacío.
Para importar perfiles existentes se pueden definir estas variables en `backend/.env`:

```dotenv
SEED_AGENT_EMAIL=
SEED_ADMIN_EMAIL=
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
```

Solo importa una cuenta si ya existe en Supabase Auth y `app_metadata.role`
coincide con `agente` o `administrador`. No crea identidades, cambia contraseñas,
asigna privilegios ni reactiva usuarios. No sobrescribe perfiles existentes.
Estas consultas usan Auth, no tablas de Supabase.

## Configurar e iniciar la API

1. Copiar `.env.example` a `.env` y completar `SUPABASE_URL`, `SUPABASE_ANON_KEY`
   y `SUPABASE_SERVICE_ROLE_KEY` con las claves de tu proyecto. La service key queda
   exclusivamente en el servidor. No se crean tablas ni se ejecuta SQL.
2. Configurar los correos de Supabase Auth y permitir en su lista de redirecciones
   `http://localhost:4173/login` y `http://localhost:4173/reset-password` (o el
   `FRONTEND_URL` elegido). La interfaz nueva se implementará después del backend.
3. Ejecutar `npm run build` y `npm start`. API: `http://127.0.0.1:4001`.
   `GET /health` comprueba que está encendida. Si falta configuración, no inicia.

El registro requiere **confirmar el correo**. Devuelve `201` con `user`, `session: null`,
`requires_email_confirmation: true` y `confirmation_sent`. Después de confirmar, el
login devuelve `user` y `session` con access/refresh tokens. Se amplía así el ejemplo
de registro del plan para evitar confirmar automáticamente correos ajenos. Si falla
el envío, la cuenta y el perfil se conservan y se puede reenviar la confirmación.
Si falla el guardado del perfil, se elimina la identidad recién creada en Auth.

Primer administrador: con la API detenida y una cuenta ya existente en Supabase Auth,
ejecutar `npm run bootstrap-admin -- correo@institucion.edu`. Asigna el rol en Auth
y en JSON, rechaza la operación si ya existe un administrador local y revierte el
cambio de Auth si falla el guardado. Es un comando local, sin ruta HTTP pública.

La demo HTML actual continúa usando sus cuentas locales: aún no está conectada a
esta API. No confundir sus credenciales de ejemplo con cuentas de Supabase.

## Endpoints del paso 2

Las rutas se sirven desde `/`; un proxy podrá publicarlas bajo `/api` más adelante.

| Método y ruta | Contrato |
|---|---|
| `POST /auth/register` | email, password (8–128), nombre, apellidos, matrícula, tipo_usuario, departamento, teléfono opcional |
| `POST /auth/login` | email, password; devuelve user + session |
| `POST /auth/refresh` | refresh_token; renueva la sesión y revisa que el perfil siga activo |
| `POST /auth/logout` | Bearer; solicita revocación global de sesiones en Auth |
| `POST /auth/forgot-password` | email; respuesta genérica sin enumerar cuentas |
| `POST /auth/resend-confirmation` | email; reenvío de la confirmación con respuesta genérica |
| `POST /auth/reset-password` | access_token, refresh_token y password; verifica la identidad y exige nuevo login al terminar |
| `GET /auth/me` | Bearer; devuelve id local, email, role y tipo_usuario |
| `GET /account/profile` | Bearer; devuelve el perfil propio |
| `PATCH /account/profile` | Bearer; solo permite nombre, telefono y departamento |

En JSON los nombres de campos son `matricula` y `telefono` sin acentos. Enviar el
access token mediante `Authorization: Bearer <token>`. No se guarda ningún token
ni contraseña en `usuarios.json`. Los errores tienen la forma
`{ "error": { "code": "...", "message": "...", "details": {} } }`.

El rol se obtiene de `app_metadata.role` verificado con Supabase Auth, nunca de
`user_metadata`, campos enviados por el navegador o el rol del JSON. Roles desconocidos
se consideran `usuario`. Los guards aceptan varios roles y no conceden al administrador
permisos exclusivos del agente. Las rutas operativas se conectarán en sus propias fases.
Un perfil inexistente o inactivo no puede iniciar sesión, renovarla ni utilizar rutas
privadas. El usuario no puede cambiar su rol, estado ni tipo institucional desde su perfil.

Cada operación usa un cliente Auth independiente sin persistencia de sesión, para
no mezclar usuarios. Hay límites en memoria por IP, JSON de máximo 16 KB, Helmet,
CORS con orígenes concretos y respuestas de autenticación sin caché. Los logs no
incluyen cuerpos, claves, tokens ni parámetros de URL.

Logout revoca refresh tokens en Supabase. El token presentado también se bloquea
en memoria hasta expirar; esa lista se pierde si se reinicia la API y otros access
tokens emitidos siguen sujetos a su vencimiento de Supabase. Las bajas de perfiles
sí se comprueban en cada petición, incluso después de reiniciar.

Referencia del proveedor: [verificación de identidad con getUser](https://supabase.com/docs/reference/javascript/auth-getuser).

## Gestión de usuarios — paso 3

Estas rutas requieren Bearer de un **administrador activo**. Un agente no puede
usarlas y un solicitante tampoco. Las respuestas privadas no se guardan en caché.

| Método y ruta | Comportamiento |
|---|---|
| `GET /admin/users?rol=&tipo_usuario=&estado=&q=` | Devuelve `{ users: [...] }`; combina filtros y busca nombre, apellidos, correo, matrícula y departamento sin distinguir mayúsculas ni acentos |
| `POST /admin/users` | Datos de registro más `rol` (`usuario` por defecto); crea la identidad Auth y el perfil JSON con el tipo institucional solicitado |
| `PATCH /admin/users/:id` | Solo admite `rol`, `tipo_usuario`, `departamento`, `estado`; devuelve `{ user: ... }` |
| `DELETE /admin/users/:id` | Baja lógica: conserva la identidad, las relaciones y el perfil con `estado: inactivo`; devuelve `{ user: ... }` |

`:id` es el identificador **local del perfil**, no el UUID de Supabase. El alta devuelve
`201` con `user`, `requires_email_confirmation` y `confirmation_sent`; mantiene la
confirmación de correo del paso 2 y no devuelve contraseñas. Correo y matrícula no
pueden repetirse, incluso entre altas simultáneas. El cuerpo POST usa las mismas claves
sin acentos del registro (`email`, `password`, `nombre`, `apellidos`, `matricula`,
`tipo_usuario`, `departamento`, `telefono` opcional), más `rol`.

Al cambiar el rol, se actualiza `app_metadata.role` en Auth conservando los demás
metadatos. Los permisos de la siguiente petición se comprueban de nuevo con Auth;
un rol enviado en el navegador o guardado en JSON no concede acceso por sí solo.
No se sincroniza el tipo institucional con `user_metadata`: su fuente es el perfil JSON.

La baja es idempotente y bloquea login, renovación y acceso con tokens ya emitidos.
`PATCH` con `estado: activo` reactiva el perfil; no se utiliza el bloqueo opcional de
Supabase, por lo que la baja aplica a esta API. El último administrador activo no puede
darse de baja, desactivarse ni perder su rol (`409 ULTIMO_ADMINISTRADOR`). Si hay otro
administrador activo, puede realizarse esa operación, incluso sobre la cuenta propia.

Las escrituras verifican de nuevo los permisos del administrador **dentro del mutex**:
una solicitud que esperó en la cola no conserva privilegios que ya le retiraron. Si falla
el guardado local durante el alta se elimina la identidad recién creada. Si falla una
edición de rol se intenta restablecer el rol previo **antes de liberar la cola**. Ante un
fallo también de esa compensación, se devuelve `503 COMPENSACION_PENDIENTE` para
revisar la cuenta en Auth. Auth y JSON no forman una transacción distribuida: un corte
abrupto del proceso entre ambos requiere revisar su consistencia al recuperarlo.

## Catálogo e imágenes — paso 4

| Método y ruta | Acceso y resultado |
|---|---|
| `GET /resources?tipo=&categoria=&q=&disponible=` | Público; `{ resources: [...] }`, filtros combinables |
| `GET /resources/:id` | Público; `{ resource: ... }`, o 404 si está retirado |
| `GET /categories` | Público; categorías activas para los filtros del catálogo |
| `GET /admin/resources` | Administrador; incluye recursos retirados y acepta los mismos filtros |
| `POST /admin/resources` | Administrador; crea recurso e inventario inicial |
| `PUT /admin/resources/:id` | Administrador; actualiza datos del catálogo |
| `DELETE /admin/resources/:id` | Administrador; baja lógica conservando las relaciones y la imagen |
| `POST /admin/resources/:id/image` | Administrador; recibe una imagen y devuelve el recurso actualizado |
| `GET /admin/categories` | Administrador; incluye categorías retiradas |
| `POST /admin/categories` | Administrador; crea una categoría |
| `PUT /admin/categories/:id` | Administrador; actualiza una categoría |
| `DELETE /admin/categories/:id` | Administrador; retira una categoría |

Los cuerpos de categoría usan `nombre`, `tipo` (`espacio` o `equipo`) y `activo`
opcional. No se permiten nombres duplicados dentro del mismo tipo, sin distinguir
acentos ni mayúsculas. Una categoría con recursos activos no puede retirarse; su
tipo no puede cambiar mientras tenga recursos asociados, incluso históricos.

El alta de recurso recibe `nombre`, `descripcion`, `tipo`, `id_categoria`, `ubicacion`,
`capacidad`, `cantidad_total`, `estado` y `activo`. Por defecto: descripción vacía,
capacidad cero, cantidad uno, estado `disponible` y activo `true`. Los espacios siempre
tienen cantidad total uno. La cantidad disponible se inicializa con la cantidad total.
Se exige una categoría activa del mismo tipo.

El `PUT` recibe los datos descriptivos completos (`nombre`, `descripcion`, `tipo`,
`id_categoria`, `ubicacion`, `capacidad`); `estado` y `activo` son opcionales y se conservan
si se omiten. No permite cambiar el tipo de un recurso existente ni enviar identificadores,
fechas, `imagen_url`, `cantidad_total` o `cantidad_disponible`. Los cambios posteriores
de inventario corresponden al agente en el paso 6, conforme a RNF-06.

La baja establece `activo: false` y `estado: inactivo`; no elimina el registro. Para
reactivarlo, enviar el `PUT` con sus datos y `activo: true`, `estado: disponible`.
No se retiran recursos con reservas o préstamos pendientes/activos, ni se reduce la
capacidad de un espacio por debajo de sus reservas vigentes. Estas comprobaciones,
la categoría y los permisos del administrador se verifican dentro del mutex común.

El catálogo público oculta recursos retirados y categorías inactivas. Un recurso en
mantenimiento permanece visible. El filtro `disponible=true|false` comprueba el estado
y las existencias actuales; para horarios y disponibilidad por fecha usar los endpoints
del paso 5. No devuelve datos de personas ni solicitudes.

### Configurar Storage y cargar imágenes

Crear en Supabase Storage un bucket **público** llamado `recursos`, o configurar
`STORAGE_BUCKET` con otro nombre. Permitir PNG, JPEG y WebP y un tamaño máximo de
5 MB en la configuración del bucket. La API usa la service key del servidor para
escribir. No se crean carpetas locales de imágenes ni se añaden assets de muestra.
El bucket debe ser público para utilizar las URLs de
[getPublicUrl](https://supabase.com/docs/reference/javascript/file-buckets-getpublicurl).

Enviar `multipart/form-data` con **un solo archivo en el campo `image`**, sin campos
adicionales. El navegador debe generar el `Content-Type` y su boundary al usar FormData.
El backend comprueba permisos antes de recibir el archivo, limita su tamaño a 5 MB y
verifica la firma binaria de PNG, JPEG o WebP y su coincidencia con el MIME declarado.
No acepta SVG. Esta verificación no decodifica ni recomprime la imagen. El nombre original
se descarta: Storage recibe una ruta `id-recurso/uuid.ext` generada por el servidor.

El archivo se recibe en memoria con
[Multer](https://expressjs.com/en/resources/middleware/multer/); no se guarda en disco.
La URL nueva solo se publica en JSON después de completar la subida. Si falla el
guardado, se intenta eliminar el archivo recién subido sin tocar la imagen anterior.
Al reemplazar una imagen se elimina la anterior únicamente si su URL pertenece al
mismo bucket, servidor y recurso. Si esa limpieza posterior falla, se mantiene la
imagen nueva y se registra un aviso del servidor para revisar archivos huérfanos.
Un fallo también de la compensación devuelve `503 COMPENSACION_PENDIENTE`.

Las pruebas de esta fase usan transporte y Storage simulados y archivos en memoria.
Falta verificar la carga con las claves y el bucket de un proyecto real de Supabase.

## Disponibilidad y reservas de espacios — paso 5

| Método y ruta | Acceso y resultado |
|---|---|
| `GET /resources/:id/availability?fecha=YYYY-MM-DD` | Público; franjas de un día, zona horaria y señal de bloqueo completo |
| `GET /resources/:id/calendar?desde=YYYY-MM-DD&hasta=YYYY-MM-DD` | Público; `{ id_recurso, desde, hasta, zona_horaria, dias: [...] }` para día, semana o mes |
| `POST /reservations` | Autenticado; crea `{ reservation: ... }` en estado `pendiente` |
| `GET /reservations/mine` | Autenticado; historial propio en `{ reservations: [...] }` |
| `GET /reservations/:id` | Dueño, agente o administrador; detalle privado |
| `POST /reservations/:id/cancel` | Dueño, agente o administrador; cancela una reserva pendiente o aprobada |
| `GET /agente/reservations?estado=&fecha=&id_recurso=` | Solo agente; filtros combinables e información limitada del solicitante y espacio |
| `PATCH /agente/reservations/:id/status` | Solo agente; aprobar, rechazar, iniciar o finalizar |

El cuerpo de creación contiene `id_recurso`, `fecha`, `hora_inicio`, `hora_fin`,
`motivo` (5–300 caracteres) y `asistentes_estimados` (entero no negativo; cero si se
omite). El usuario se toma de la sesión y no se aceptan campos de usuario, estado o
revisión proporcionados por el cliente. Los asistentes no pueden superar la capacidad.
Solicitantes, agentes y administradores pueden crear solicitudes para sí mismos.

Se utiliza el horario de **07:00 a 21:00**, sin cruzar de día, y la zona institucional
`TIME_ZONE` (por defecto `America/Mazatlan`). La fecha y el inicio no pueden haber
pasado en esa zona, independientemente de la configuración del servidor. La precisión
es de minutos. Se acepta cualquier minuto válido; no se obliga a intervalos de 30 minutos.

Las franjas públicas usan `libre`, `en_revision`, `ocupado` y `bloqueado`. Incluyen
límites cada media hora y los límites exactos de solicitudes con otros minutos. `bloqueado`
es `true` cuando todo el horario del día está bloqueado. Una reserva pendiente bloquea
como `en_revision`; una aprobada o en curso bloquea como `ocupado`. También se respetan
los bloqueos de `bloqueos.json` y el mantenimiento del recurso. Las reservas rechazadas,
canceladas y finalizadas no ocupan horario. Un espacio retirado devuelve 404.

Los extremos son semiabiertos: una reserva que termina a las 12:00 permite que otra
empiece a las 12:00. La comprobación de solapes y el guardado ocurren dentro del mismo
mutex. Un conflicto devuelve `409 CONFLICTO_HORARIO`, con hasta tres alternativas libres
de igual duración en `error.details.alternativas`, ordenadas por cercanía al inicio pedido.
Las alternativas se buscan ese día cada 30 minutos y son orientativas: al solicitarlas
se vuelve a validar su disponibilidad. Si no hay opciones, el arreglo está vacío.

Las transiciones admitidas son:

```text
pendiente → aprobada → en_curso → finalizada
pendiente → rechazada (requiere motivo_rechazo de 5–300 caracteres)
pendiente | aprobada → cancelada
```

El PATCH recibe `{ "estado": "aprobada" }`, `{ "estado": "en_curso" }`,
`{ "estado": "finalizada" }` o `{ "estado": "rechazada", "motivo_rechazo": "..." }`.
Repetir o saltar una transición devuelve `409 TRANSICION_INVALIDA`. La aprobación
comprueba otra vez espacio, capacidad, horario, bloqueos y solicitante activo, excluyendo
su propia solicitud pendiente de la comprobación de solapes. Guarda `revisado_por` y
`revisado_en`. El administrador puede consultar y cancelar solicitudes según el plan,
pero **no aprobarlas ni acceder a la bandeja operativa del agente**.

Los calendarios admiten hasta **62 días inclusivos** por petición y no exponen motivos,
identificadores de solicitudes, solicitantes ni revisores. La disponibilidad es de ocupación:
consultar una fecha histórica no permite crear reservas en el pasado. Los calendarios y
las respuestas privadas llevan `Cache-Control: no-store`. El historial privado incluye
nombre y ubicación del recurso y nombre/apellidos/tipo institucional del solicitante;
no añade correos ni teléfonos. Las solicitudes no se borran físicamente.

Esta fase corresponde a espacios. La disponibilidad y los préstamos de equipos llegarán
en el paso 6; consultar estos calendarios con un equipo devuelve 400. Se leen los bloqueos
existentes, sin añadir una ruta de administración de bloqueos que el plan no especifica.
Los reportes y la auditoría centralizada corresponden al paso 7. La interfaz actual aún
no está conectada a estas rutas; su calendario visual se hará en la fase de frontend.

## Contrato de persistencia

- `JsonStore.open()` carga y valida las siete colecciones; crea las que faltan.
  Ante archivos corruptos o registros inválidos, informa un error y conserva el archivo.
- `read(collection)` devuelve un snapshot profundamente inmutable desde caché,
  sin copiarlo en cada lectura.
- `mutate(collection, callback)` serializa todas las escrituras del store mediante
  una cola común. Valida conflictos dentro del callback. Usa un borrador separado,
  valida su esquema, escribe un temporal en la misma carpeta, sincroniza el archivo
  y lo renombra sobre el destino. Publica el nuevo snapshot solo después del guardado.
- Si falla el callback, la validación o el guardado, la caché conserva su snapshot y
  la cola acepta operaciones posteriores. Los temporales de procesos interrumpidos
  no se leen al arrancar.
- `mutate` admite un callback opcional de compensación ante fallos. Se ejecuta antes
  de liberar el mutex; no debe iniciar otra mutación del mismo store.
- Los repositorios exponen lectura, búsqueda, inserción, actualización y mutaciones
  bajo el mismo mutex. Los identificadores no pueden duplicarse ni cambiarse.

Usar **un solo proceso escritor por carpeta**. Detener la futura API antes de ejecutar
el seed en su misma carpeta de datos. No llamar a otra mutación con `await` desde un
callback de mutación. La escritura atómica cubre **una colección**; las operaciones
coordinadas de préstamos/inventario se resolverán al implementar el paso 6.
El frontend debe servirse con `server.py`, que bloquea `/backend/` y archivos ocultos,
o con un servidor cuyo directorio público excluya el backend.

## Verificación

`npm test` compila en modo estricto y prueba concurrencia, persistencia tras reinicio,
archivos corruptos, rollback de borradores, fallos reales de escritura, inmutabilidad,
repositorios y seed idempotente. También prueba por HTTP los registros, login, renovación,
cierre, recuperación, edición de perfil, cuentas inactivas, separación de roles, CORS,
límites, administración de usuarios y compensaciones. Incluye altas simultáneas,
protección del último administrador, permisos retirados mientras una operación espera
y rollback de roles ante errores de disco. Comprueba el adaptador SDK con transporte simulado y que
no comparta sesiones. Los tests no necesitan credenciales ni red externa y usan
carpetas temporales que se eliminan al terminar. Se ejecutaron con Node 24.13.1;
el código y los tipos apuntan a Node 22. No se ha probado una conexión real con Supabase:
falta configurar el proyecto y verificar sus correos y cuentas reales.

También se prueba el catálogo público, los permisos administrativos, la integridad de
categorías y recursos ante concurrencia, las restricciones de inventario, la recepción
multipart, los límites y firmas de archivos, el reemplazo y compensación de imágenes
y el adaptador de Supabase Storage sin usar credenciales reales.

La fase 5 prueba creación, propiedad, estados, permisos exclusivos del agente,
cancelación, rechazo, capacidad, calendario anónimo, bloques, extremos contiguos,
alternativas libres, solicitudes simultáneas, zona horaria, límites de rango y persistencia
tras reinicio. También simula fallos de disco para comprobar que no se publiquen reservas
ni aprobaciones que no se guardaron. Estas pruebas usan Auth simulado y JSON temporal;
la conexión y las cuentas reales de Supabase siguen pendientes de configuración.

Desde la raíz del repositorio, `python -m unittest test_server.py` comprueba que la
demo no exponga los archivos privados y que los recursos públicos sigan funcionando.
