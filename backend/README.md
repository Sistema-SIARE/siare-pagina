# Backend SIARE — pasos 1, 2 y 3

Implementados los primeros tres pasos de `plan-backend.md`: tipos de dominio, store
JSON, repositorios, seed, API HTTP, autenticación, permisos por rol, perfil institucional
y gestión administrativa de usuarios.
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

Desde la raíz del repositorio, `python -m unittest test_server.py` comprueba que la
demo no exponga los archivos privados y que los recursos públicos sigan funcionando.
