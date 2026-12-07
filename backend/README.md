# Backend SIARE

## Actualización posterior a la revisión de requisitos

El frontend React ya está conectado a esta API. Las referencias posteriores a una
interfaz pendiente describen el estado de las fases originales.

El permiso opcional `app_metadata.can_manage_catalog = true`, asignado únicamente
desde el servidor, habilita las rutas administrativas de recursos y categorías,
incluida la carga de imágenes, sin conceder administración de usuarios o reportes.
No se acepta desde el registro ni desde la edición del perfil. Las escrituras vuelven
a consultar Auth antes de confirmar el cambio. Sin ese permiso, la matriz original
de roles se mantiene.

Las devoluciones de condición `regular` o `danada` exigen observaciones de al menos
cinco caracteres. La verificación actual comprende 113 pruebas automatizadas.
También se comprobó carga y lectura pública de una imagen real en Storage, retirando
el archivo de verificación al terminar. Los flujos completos con navegador y cada rol
deben distinguirse de estas pruebas aisladas.

Implementados los ocho pasos de `plan-backend.md`: tipos de dominio, store
JSON, repositorios, seed, API HTTP, autenticación, permisos por rol, perfil institucional
y gestión administrativa de usuarios, recursos, categorías e imágenes, disponibilidad
y reservas de espacios, préstamos de equipos, inventario, devoluciones, reportes,
auditoría y ejecución con Docker. No utiliza SQL ni un servicio de base de datos.
Supabase se utiliza para Auth e imágenes. La demo HTML/Python de la raíz sigue
independiente; la interfaz React y su conexión con esta API están pendientes.

## Uso

Requiere Node.js 22.9 o posterior y npm, o Docker Desktop con contenedores Linux.
Para Node, desde `backend/`, copiar `.env.example` a `.env` **solo si no existe** y
completar las tres claves `SUPABASE_*` antes de iniciar la API. Después:

```powershell
npm ci
npm run seed
npm start
```

`npm run seed` compila TypeScript y crea las siete colecciones en `data/`.
Agrega ocho categorías, tres espacios y tres tipos de equipo: cinco proyectores,
tres bocinas y cuatro micrófonos. Repetirlo no duplica registros ni restablece
existencias, estados o nombres modificados. No genera reservas ni préstamos falsos.

`DATA_DIR` permite elegir otra carpeta. Las rutas relativas se resuelven desde
`backend/`, incluso si se ejecuta el código compilado desde otro directorio.
Los JSON de ejecución, credenciales y archivos compilados quedan fuera de Git.
No hay SQL ni librerías de base de datos.

`npm run build` compila únicamente el código de ejecución. `npm test` compila además
las pruebas y las ejecuta; no es necesario para arrancar una instalación ya compilada.
El servidor local escucha por defecto en `HOST=127.0.0.1`, `PORT=4001`.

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
   `http://127.0.0.1:5152/login` y `http://127.0.0.1:5152/reset-password` (o el
   `FRONTEND_URL` elegido para la interfaz React).
3. Ejecutar `npm run build` y `npm start`. API: `http://127.0.0.1:4001`.
   `GET /health` comprueba HTTP y estado local de persistencia. Devuelve 503 si está
   cerrando o necesita recuperación; no comprueba la conectividad con Supabase.
   Si falta configuración o una URL es inválida, no inicia y muestra los campos a revisar,
   sin imprimir valores de claves. Si el puerto está ocupado, también lo indica.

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

Esta fase corresponde a espacios. Los equipos utilizan la disponibilidad del paso 6;
consultar calendarios por franjas con un equipo devuelve 400. Se leen los bloqueos
existentes, sin añadir una ruta de administración de bloqueos que el plan no especifica.
Los reportes y la auditoría centralizada corresponden al paso 7. La interfaz actual aún
no está conectada a estas rutas; su calendario visual se hará en la fase de frontend.

## Préstamos, inventario y devoluciones — paso 6

| Método y ruta | Acceso y resultado |
|---|---|
| `POST /loans` | Autenticado; crea solicitud pendiente sin descontar existencias |
| `GET /loans/mine` | Historial propio en `{ loans: [...] }` |
| `GET /loans/:id` | Dueño, agente o administrador; detalle privado |
| `POST /loans/:id/cancel` | Solo el dueño y solo mientras esté pendiente |
| `GET /agente/loans?estado=` | Solo agente; bandeja operativa |
| `PATCH /agente/loans/:id/authorize` | Solo agente; registra receptor, valida disponibilidad y descuenta todos los ítems |
| `PATCH /agente/loans/:id/reject` | Solo agente; rechaza una solicitud pendiente con motivo |
| `PATCH /agente/loans/:id/deliver` | Solo agente; registra la entrega de un préstamo autorizado |
| `PATCH /agente/loans/:id/cancel` | Solo agente; cancela un autorizado sin entregar y reintegra sus unidades |
| `PATCH /agente/loans/:id/return` | Solo agente; recibe un entregado y registra su devolución |
| `GET /agente/inventory` | Solo agente; equipos, existencias, unidades comprometidas y fuera de servicio |
| `PATCH /agente/inventory/:id` | Solo agente; ajuste de total, disponible y/o estado |
| `GET /resources/:id/availability` | Público; resumen de existencias de un equipo |
| `GET /resources/:id/availability?desde=...&hasta=...` | Público; además calcula cantidad proyectada para el intervalo |

Se añaden las rutas `deliver` y cancelación del agente para completar las transiciones
`autorizado → entregado` y `autorizado → cancelado` que aparecen en el plan pero no
tenían un endpoint asignado. El administrador no hereda operaciones del agente.
Las respuestas privadas usan `{ loan: ... }`, `{ loans: [...] }`, `{ inventory: [...] }`
o `{ resource: ... }` y no se guardan en caché.

### Solicitar, autorizar y entregar

El POST recibe `motivo` (5–300 caracteres), `fecha_salida`, `fecha_devolucion_esperada`
y `items: [{ id_recurso, cantidad }]`. Acepta de 1 a 50 recursos diferentes, cantidades
enteras positivas y equipos activos de una categoría activa. Rechaza espacios, duplicados,
campos de usuario/estado falsificados, equipos en mantenimiento y falta de capacidad.
Cada usuario puede solicitar para sí mismo, independientemente de su rol.

Las fechas de equipos son **instantes ISO con Z u offset**, no horas sin zona. La salida
no puede estar en un minuto pasado, la devolución esperada debe ser posterior a la salida
y futura. Las fechas se guardan normalizadas en UTC. Esta precisión de minutos permite
capturar la salida en el minuto actual sin que la latencia de la petición la vuelva inválida.

Las pendientes ocupan disponibilidad proyectada pero no descuentan `cantidad_disponible`.
El cálculo utiliza el **máximo de unidades simultáneas** del intervalo, respetando extremos
contiguos. Reconstruye el cupo utilizable sumando a las existencias libres las unidades ya
descontadas por autorizados/entregados. Esto evita el doble descuento del pseudocódigo
del plan y evita sumar solicitudes cuyos horarios no coinciden entre sí. Los vencidos sin
devolver siguen ocupando sus unidades hasta devolverlos o cancelar un autorizado sin entregar.

El PATCH de autorización exige `receptor_nombre`, `receptor_matricula`, `receptor_correo`,
`fecha_salida` y `fecha_devolucion_esperada`. Vuelve a revisar permisos, solicitante activo,
intervalo y disponibilidad excluyendo la propia solicitud. También exige unidades físicas
libres **en ese momento**, por lo que una reserva futura proyectada puede necesitar esperar
una devolución antes de autorizarse. Registra `id_agente` desde la sesión.

La entrega exige estado `autorizado`, que la salida ya haya llegado, solicitante activo y
equipos disponibles para uso. No vuelve a descontar inventario. El rechazo usa
`{ "motivo_rechazo": "..." }` con 5–300 caracteres. Las cancelaciones o rechazos pendientes
liberan el intervalo sin alterar existencias; cancelar un autorizado reintegra una sola vez.

### Devolver y ajustar inventario

La devolución exige `condicion_devolucion: buena | regular | danada`, acepta
`observaciones_devolucion` y una `fecha_devolucion_real` opcional; por defecto usa el reloj
del servidor. Solo admite préstamos entregados y fechas entre la entrega y el momento
actual. Repetir una devolución devuelve 409, incluso entre peticiones simultáneas.

Una devolución buena o regular reintegra todas sus unidades. Con daño se exige una
descripción de al menos cinco caracteres y todos los equipos de ese préstamo pasan a
`mantenimiento`. Por defecto **no** se reintegran sus unidades (`RETURN_DAMAGED_TO_AVAILABLE=false`).
Si se configura `true`, se reintegra el número de unidades, pero los equipos siguen en
mantenimiento hasta que el agente registre su reparación. La condición aplica a todos
los ítems del préstamo, conforme al campo único previsto en el plan.

El ajuste recibe uno o más de `cantidad_total`, `cantidad_disponible`, `estado`. Exige
`0 <= disponible <= total` y que unidades disponibles más autorizadas/entregadas no
superen el total. También impide reducir el cupo por debajo de solicitudes pendientes
simultáneas. No permite modificar espacios ni el flag administrativo `activo` del catálogo.
Un equipo reparado se recupera ajustando su cantidad disponible y estado de forma explícita.

El resumen público no expone solicitantes, receptores ni motivos: devuelve total, disponible,
número de préstamos activos, unidades comprometidas y estado. Con `desde` y `hasta` juntos
añade `cantidad_proyectada`; esos parámetros deben ser instantes ISO. El parámetro `fecha`
corresponde a los espacios. La proyección usa los compromisos actualmente registrados,
no pretende reconstruir un historial de existencias pasadas.

Las autorizaciones, entregas, cancelaciones autorizadas, devoluciones y ajustes registran
auditoría de movimientos sin incluir contraseñas, tokens ni correos. Los reportes y la
auditoría general de las otras operaciones se describen en el paso 7. Estas rutas aún
no están conectadas a la interfaz de la demo.

## Reportes y auditoría general — paso 7

Las cuatro rutas siguientes son **solo para un administrador activo**, con Bearer y
`Cache-Control: no-store`. No dan al administrador permisos operativos del agente.

| Método y ruta | Resultado |
|---|---|
| `GET /admin/stats` | Totales actuales de perfiles, recursos, reservas y préstamos, con estados y vencidos |
| `GET /admin/reports/usage?desde=YYYY-MM-DD&hasta=YYYY-MM-DD` | Demanda de espacios, horas confirmadas, estados y horas pico |
| `GET /admin/reports/loans?desde=YYYY-MM-DD&hasta=YYYY-MM-DD` | Estados de préstamos y equipos más solicitados por unidades |
| `GET /admin/audit` | Historial de acciones con filtros y paginación |

Los reportes requieren ambas fechas, inclusivas, en orden, con máximo 366 días. Usan
`TIME_ZONE` y devuelven `generado_en` y el periodo consultado. Las estadísticas generales
no tienen filtro de fechas. Los cálculos se hacen desde snapshots JSON en memoria.
Un rango sin datos devuelve ceros y listas vacías. Los recursos retirados conservan su
presencia en los reportes históricos, con su nombre e identificador.

### Significado de las métricas

- **Usuarios:** perfiles locales por rol y estado. **Recursos:** total de registros,
  espacios y equipos; `activos` cuenta los publicados de categorías activas, incluyendo
  mantenimiento. No significa disponibilidad por horario.
- **Uso:** selecciona reservas por su campo `fecha`, independientemente de cuándo se
  crearon. `por_estado` y `por_espacio` cuentan sus estados actuales.
- `horas_solicitadas` suma duración programada de todas esas solicitudes, incluidas
  pendientes, canceladas y rechazadas. `horas_confirmadas` solo suma las actualmente
  aprobadas, en curso o finalizadas. No son horas medidas de uso físico.
- `horas_pico` reparte los minutos confirmados en intervalos horarios, contando
  correctamente reservas como 09:45–10:15. Suma días y espacios del periodo, de modo
  que puede superar 60 minutos por franja. Se ordena por minutos, de mayor a menor.
- **Préstamos:** selecciona por la fecha institucional de `fecha_salida`, no por fecha
  UTC ni por creación. Es una cohorte de salidas: no incluye todas las operaciones que
  pudieran solaparse con el periodo si salieron antes.
- `activos` son autorizados o entregados. `vencidos` es el subconjunto activo cuya
  devolución esperada ya llegó; no se cuenta como un estado adicional. `devueltos`
  cuenta los cerrados en ese estado, aunque se hayan devuelto con retraso.
- `equipos_mas_solicitados` suma unidades pedidas en todos los estados y cuenta las
  solicitudes de cada equipo. Incluye demanda rechazada/cancelada. Las unidades
  autorizadas agrupan estados actualmente autorizado, entregado o devuelto; las
  devueltas solo el último. No reconstruye antiguas autorizaciones canceladas.

Los reportes agregados no devuelven nombres de solicitantes, receptores, correos,
matrículas, observaciones ni motivos. La exportación CSV opcional de la interfaz no
añade un endpoint en esta fase; los datos se entregan como JSON.

### Consulta y cobertura de auditoría

`GET /admin/audit` acepta filtros exactos `accion`, `entidad`, `id_usuario`, `id_entidad`,
un periodo opcional con `desde` y `hasta` juntos (hasta 366 días), `page` desde 1 y `limit`
de 1 a 200 (por defecto 50). Devuelve `{ events: [...], pagination: { page, limit, total,
pages } }`. Ordena por instante real descendente y por ID para desempatar, incluso
si un registro importado contiene un offset distinto. Las fechas de filtro son locales
a la institución. No hay rutas de alta, edición o borrado de auditoría.

Cada evento guarda actor local, acción, entidad, ID afectado, instante y detalle
operativo permitido. Se registra:

- Registro público, alta administrativa, cambios de rol/tipo/estado y bajas/reactivaciones.
- Actualización del perfil propio y configuración del primer administrador.
- Inicio, renovación y cierre de sesión y cambio de contraseña confirmados.
- Alta, edición y retiro de recursos/categorías y actualización de imagen.
- Solicitud, cancelación y cambios de estado de reservas y préstamos.
- Autorizaciones, entregas, devoluciones y ajustes de inventario, conservando los
  eventos existentes del paso 6 sin generar un segundo evento para el mismo movimiento.

El detalle usa una lista permitida: campos modificados, estados/roles, cantidades,
IDs de equipos y condición de devolución. También valida estructuras anidadas y descarta
claves no previstas. No copia valores personales, cuerpos de peticiones, imágenes,
URLs de Storage, correos, contraseñas ni tokens. Los campos modificados pueden figurar
por su nombre (por ejemplo `telefono`), sin su valor. El rechazo conserva su motivo en
el registro privado de la solicitud, no en auditoría.

Las operaciones locales se guardan **junto con su evento** mediante `transaction`.
Los intentos rechazados y las operaciones no confirmadas no aparecen como cambios
exitosos. Una baja de usuario que ya estaba inactivo no agrega otro evento de baja.
Las lecturas de reportes/auditoría tampoco generan eventos para evitar alterar su propia
consulta. No se reconstruyen hechos anteriores ni se auditan cambios manuales a archivos
o el seed de configuración. El historial es de solo lectura por API; el JSON no es un
registro criptográfico contra alteraciones de alguien con acceso al sistema de archivos.

Auth y Storage siguen siendo servicios externos: el diario local no los convierte en
una transacción distribuida. Las altas y cambios de rol conservan su compensación antes
de liberar la cola si falla el guardado local. Si falla la auditoría de una operación ya
realizada en Auth (por ejemplo cambio de contraseña o cierre de sesión), la API informa
el error; esa operación externa puede haberse realizado. En login/renovación se revoca
la sesión recién emitida si no se pudo registrar la auditoría.

## Docker, configuración y operación — paso 8

Desde la **raíz del repositorio**, copiar `backend/.env.example` a `backend/.env`
solo la primera vez y completar Supabase. La construcción no necesita esas claves;
el servidor sí las exige al arrancar. Con Docker Desktop en modo Linux:

```powershell
docker compose config --quiet
docker compose build backend
docker compose run --rm --no-deps backend node dist/src/seed.js
docker compose up -d backend
docker compose ps
```

Si ya hay una API utilizando esos datos, ejecutar `docker compose stop backend`
**antes** del seed. El contenedor de ejecución no contiene TypeScript ni las fuentes:
los comandos de mantenimiento se ejecutan con `node dist/src/...`, como en el ejemplo,
en lugar de los scripts npm que compilan para desarrollo.

La API queda en `http://127.0.0.1:4001`; comprobar
`http://127.0.0.1:4001/health`. Las rutas se sirven directamente (`/auth`, `/resources`,
etc.); el proxy `/api` se configurará al conectar el frontend. No se publica la API a
internet ni se crea un enlace público con este Compose.

Para usar otro puerto **de la computadora**, definir, por ejemplo,
`$env:SIARE_PORT = '4401'` antes de `docker compose up -d backend`. El puerto interno
del contenedor sigue siendo 4001. La publicación permanece limitada a 127.0.0.1.

Operaciones habituales:

```powershell
docker compose logs --tail 100 backend
docker compose stop backend
docker compose up -d backend
docker compose down
```

`down` retira el contenedor y su red, pero conserva `backend/data` en la computadora.
No escalar este servicio a varias réplicas: los JSON requieren **un solo proceso escritor**.
Tampoco ejecutar la API con Node y Docker simultáneamente sobre la misma carpeta.

Para configurar el primer administrador desde Docker, crear antes su cuenta en Auth:

```powershell
docker compose stop backend
docker compose run --rm --no-deps backend node dist/src/index.js --bootstrap-admin correo@institucion.edu
docker compose up -d backend
```

### Imagen y datos persistentes

El Dockerfile usa dos etapas con Node 22 Alpine. Instala según `package-lock.json`,
compila solo `src`, retira dependencias de desarrollo y copia al runtime únicamente JS,
dependencias de ejecución y `package.json`. No se ejecutan hooks de instalación de
dependencias. `.dockerignore` permite únicamente los archivos necesarios para compilar:
credenciales, JSON locales, pruebas, compilados previos y cachés no se envían al build.

El runtime usa el usuario `node`, raíz de solo lectura, sin capacidades adicionales y
un healthcheck HTTP. Compose inyecta las variables en ejecución y monta solamente
`./backend/data` sobre `/app/data`. **No monta `uploads`**: las imágenes van a Storage y
no se crea una carpeta local vacía sin uso. En Linux, la carpeta montada debe permitir
escritura al usuario del contenedor (UID 1000).

El cierre por SIGINT/SIGTERM deja de aceptar peticiones, cierra conexiones ociosas y
espera la cola de escrituras. Tras 20 segundos se cierran las conexiones HTTP pendientes;
Compose concede 30 segundos antes de forzar la salida. Si el proceso se interrumpe durante
una transacción, se aplica la recuperación descrita más abajo. Un healthcheck fallido no
repara el disco ni garantiza un reinicio automático: revisar la causa y reiniciar la API.

Si se actualiza el código, reconstruir con `docker compose up -d --build backend`.
El catálogo y las solicitudes permanecen en el bind mount, no dentro de la imagen.
Cambiar `.env` requiere recrear el servicio con `docker compose up -d --force-recreate backend`;
`docker compose restart` por sí solo conserva las variables previas del contenedor.

Referencia: [Dockerfile](https://docs.docker.com/reference/dockerfile/) y
[servicios de Compose](https://docs.docker.com/reference/compose-file/services/).

### Variables

| Variable | Uso y valor predeterminado |
|---|---|
| `NODE_ENV` | `development` local; Compose fija `production` |
| `HOST` | `127.0.0.1` local; Compose fija `0.0.0.0` dentro del contenedor |
| `PORT` | 4001; Compose fija el puerto interno 4001 |
| `DATA_DIR` | `./data` relativo a `backend/`; Compose fija `/app/data` |
| `SUPABASE_URL` | Obligatoria: URL HTTP(S) del proyecto |
| `SUPABASE_ANON_KEY` | Obligatoria: clave pública usada por Auth desde el backend |
| `SUPABASE_SERVICE_ROLE_KEY` | Obligatoria: clave privada de administración y Storage; no va al frontend |
| `STORAGE_BUCKET` | `recursos`; debe existir y ser público para las imágenes |
| `TIME_ZONE` | `America/Mazatlan`; zona institucional IANA válida |
| `RETURN_DAMAGED_TO_AVAILABLE` | `false`; política de cantidades dañadas descrita en paso 6 |
| `FRONTEND_URL` | `http://127.0.0.1:5152`; destino de confirmación y recuperación |
| `CORS_ORIGIN` | Orígenes separados por comas; incluye 127.0.0.1:5152, localhost:5152, localhost:4173 y localhost:8081, sin comodines |
| `SEED_AGENT_EMAIL`, `SEED_ADMIN_EMAIL` | Opcionales; perfiles existentes en Auth con el rol esperado |
| `SIARE_PORT` | Solo Compose: puerto publicado en la computadora, 4001 por defecto |

No se utiliza `ADMIN_BOOTSTRAP_SECRET` porque el bootstrap es un comando local, no una
ruta pública. Tampoco se utiliza `UPLOAD_DIR`, ya que no se almacenan imágenes en disco.
Conservar `.env` fuera de Git; no copiar claves a código, al Dockerfile ni a argumentos de build.

### Respaldo y recuperación

Detener primero la API y respaldar **toda** `backend/data`, incluido cualquier diario
pendiente. No hace falta respaldar `node_modules` o `dist`: se regeneran. Por ejemplo,
desde la raíz en PowerShell, guardar un archivo fuera del repositorio:

```powershell
docker compose stop backend
$siareBackup = Join-Path $env:USERPROFILE ('siare-datos-' + (Get-Date -Format yyyyMMdd-HHmmss) + '.tar.gz')
tar -czf $siareBackup -C backend data
docker compose up -d backend
```

Para restaurar, mantener la API detenida, conservar antes una copia de los datos actuales
y colocar la carpeta `data` completa del respaldo en `backend/data`. No eliminar el diario
de transacciones para forzar un arranque. Al reiniciar se recupera antes de aceptar tráfico.
Las cuentas de Auth y los archivos de Storage requieren su propio respaldo en Supabase;
no están incluidos en los JSON locales.

### Validación y límites pendientes

Se construyó y probó la imagen real con Node **22.23.5**. Se verificaron usuario no root,
raíz de solo lectura, exclusión de credenciales/fuentes/pruebas/TypeScript, healthcheck,
seed idempotente y persistencia de una marca al **recrear** el contenedor sobre una carpeta
aislada. El cierre del contenedor terminó con código 0. Se retiraron los contenedores y
datos temporales; queda disponible la imagen local `siare-backend:local`.

La suite automática consta de **111 pruebas** y se ejecutó con Node 24.13.1. Incluye
arranque real del JS compilado, cierre que espera escrituras y rechazo de configuración
incompleta sin imprimir claves. Las pruebas de Auth/Storage usan proveedores simulados;
el contenedor de arranque usó claves ficticias sin llamar a Supabase. **Falta comprobar
cuentas, correos y carga de imágenes contra un proyecto real configurado**, y falta
implementar/conectar el frontend. Estos pasos no se sustituyen por un healthcheck correcto.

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
- `transaction([...colecciones], callback)` valida todos los borradores y coordina
  préstamos, recursos y auditoría bajo ese mismo mutex. Las colecciones se publican
  juntas en caché únicamente tras confirmar el guardado.
- También admite un callback de compensación que se ejecuta ante fallos antes de
  liberar la cola, incluso cuando el error impide iniciar la escritura. Se utiliza
  para limpiar identidades/imágenes externas o revertir cambios de rol.

Las transacciones utilizan temporalmente `data/.transaction.json`: es un **diario de
recuperación**, no una caché ni una base de datos. Guarda snapshots anteriores y nuevos.
Mientras tiene estado `prepared`, un reinicio restaura los anteriores; con `committed`,
completa los nuevos. Al terminar se elimina automáticamente. Si queda pendiente su limpieza,
no se permite otra escritura hasta eliminarlo, para no recuperar después un snapshot antiguo.
Los temporales y el diario están fuera de Git y del directorio público servido por la demo.

Si falla una escritura entre archivos, se intenta restaurar todo antes de liberar el mutex.
Si también falla esa restauración, se bloquean lecturas y escrituras con
`503 PERSISTENCIA_NO_DISPONIBLE` hasta reparar el problema del disco y reiniciar la API.
El arranque recupera el diario **antes de cargar las colecciones en caché**. Un diario
corrupto o inválido impide iniciar y se conserva para revisión: no borrarlo para forzar
el arranque. La recuperación cubre interrupciones del proceso; no equivale a una garantía
contra fallos físicos del disco o pérdida de energía del sistema de archivos.

Usar **un solo proceso escritor por carpeta**. Detener la futura API antes de ejecutar
el seed en su misma carpeta de datos. No llamar a otra mutación con `await` desde un
callback de mutación o transacción. `mutate` cubre una colección; `transaction` coordina
varias con recuperación. El diario JSON no coordina servicios externos como Supabase Auth.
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

La fase 6 prueba préstamos con varios equipos, disponibilidad por concurrencia máxima,
autorizaciones simultáneas, protección de inventario, entrega, cancelación, daño y
devoluciones simultáneas sin doble reintegro. Incluye errores reales de disco y escenarios
de diario preparado/confirmado para verificar que, al reiniciar, se restaure el préstamo,
el inventario y la auditoría coherentes. No necesita SQL ni nuevas dependencias.

La fase 7 verifica métricas con estados y duraciones parciales, límites y filtros de
fechas, agrupaciones históricas, vencidos, salidas por fecha institucional, periodos
vacíos, permisos de reportes y paginación estable de auditoría. Comprueba el descarte
de secretos en detalles anidados, los eventos de sesiones/perfiles/usuarios y la
recuperación conjunta de un cambio con su registro. La validación sigue usando Auth
simulado; falta probar la conexión con las cuentas reales de Supabase.

Desde la raíz del repositorio, `python -m unittest test_server.py` comprueba que la
demo no exponga los archivos privados y que los recursos públicos sigan funcionando.
