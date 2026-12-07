# Frontend de SIARE

## Ampliaciones posteriores a la revisión de requisitos

- Perfil editable en `/account/profile`, con datos institucionales de solo lectura.
- Agenda mensual del encargado, selección de día y confirmación antes de aprobar.
- Indicadores de devoluciones de hoy y unidades entregadas sin devolver.
- Resúmenes de unidades al autorizar/devolver y fecha real de devolución opcional.
- Observaciones obligatorias para devoluciones regulares o dañadas.
- Indicador mensual de reservas, distribución por estado y vista previa de imágenes.
- Catálogo accesible en `/agente/resources` únicamente para encargados con el permiso
  `can_manage_catalog` verificado por Auth. El permiso permite gestionar espacios,
  equipos, categorías e imágenes; no permite administrar usuarios ni consultar reportes.
  Los demás encargados conservan los permisos originales.

La compilación final y las 56 pruebas automáticas del frontend pasan. Estas pruebas
no sustituyen una revisión visual ni la ejecución manual de todos los formularios.
El enlace temporal sirve `dist/` y `/api` mediante un proceso local adicional.

Pasos 1 a 8 del plan: base React, tokens, Tailwind, layout institucional, sesión
con rutas protegidas por rol, formularios de acceso, catálogos de espacios y
equipos, reservas, préstamos, panel del encargado de área, panel de administración,
carga diferida por ruta, accesibilidad y diseño responsivo.
Modo oscuro por defecto, azul de acción, superficies neutras y sin sombras ni
degradados. Se conserva el nombre SIARE sin símbolo. El tema claro es opcional y
la preferencia se guarda en este navegador.

## Ejecutar

Requiere Node.js 22.9 o posterior. Desde la raíz del repositorio:

```powershell
cd frontend
npm ci
npm run dev
```

Abre `http://127.0.0.1:5152`. Detén el servidor con Ctrl+C.
Después de instalar, basta ejecutar `npm run dev` en esta carpeta.
El prototipo anterior sigue separado: `iniciar.bat` abre la demo en el puerto 4173.

```powershell
npm run typecheck
npm test
npm run build
npm run preview
```

`build` comprueba TypeScript y genera `dist/`; `preview` permite revisar esa
compilación local en el puerto 5152. Detén `dev` antes de usar `preview`.

## Interfaz y sesión implementadas

- Inicio, navegación, indicador de sección activa y página de dirección desconocida.
- Menú móvil con cierre mediante Escape, foco contenido y cierre al cambiar de ruta.
- Tema persistente, sincronización entre pestañas y alternativa si el almacenamiento
  está bloqueado.
- Tokens semánticos en `src/styles/tokens.css`, expuestos a Tailwind en
  `tailwind.config.js`; estilos compartidos en `src/styles/index.css`.
- Layout público reutilizable en `src/components/layout/PublicShell.tsx`.

- Tipos de usuario, recursos, reservas y préstamos, alineados con los contratos del backend.
- `AuthProvider` y `useAuth`: estado de sesión, `login`, `logout` y `revalidate`.
- Cliente Axios con `baseURL = VITE_API_URL || '/api'`, timeout de 15 segundos,
  Bearer y tratamiento de errores del backend sin mostrar errores internos de Axios.
- Restauración mediante `GET /auth/me`, renovación con `POST /auth/refresh`
  y cierre con `POST /auth/logout`. El método de login usa `POST /auth/login`.
- Formularios de ingreso, registro, recuperación y nueva contraseña con validación
  local, errores del servidor, reenvío de confirmación y confirmación por correo.
- Enlaces de Supabase procesados antes de montar el router y ante cambios del
  fragmento; las credenciales se borran de la dirección y nunca se muestran en
  pantalla. El destino posterior al ingreso solo acepta rutas internas permitidas
  para el rol verificado.

- Catálogo público de espacios (`/espacios`) con filtros por búsqueda, categoría
  y capacidad mínima, e indicador de disponibilidad del día.
- Detalle de espacio (`/espacios/:id`) con calendario mensual (`react-day-picker`),
  franjas de 30 minutos de 07:00 a 21:00 en zona `America/Mazatlan`, selección de
  rango contiguo y formulario de solicitud (`POST /reservations`) con alternativas
  ante conflictos `409 CONFLICTO_HORARIO`.
- Seguimiento privado de apartados en `/account/reservations` y
  `/account/reservations/:id` con filtro por estado, línea de tiempo y diálogo de
  cancelación (`POST /reservations/:id/cancel`).
- Catálogo público de equipos (`/equipos`) con filtros por búsqueda, categoría
  y disponibilidad, detalle (`/equipos/:id`) con existencias y disponibilidad
  proyectada por intervalo, solicitud individual o múltiple (`POST /loans`) y
  seguimiento/cancelación en `/account/loans` y `/account/loans/:id`.
- Limpieza de consultas privadas y selección múltiple al cambiar o cerrar sesión.

- Panel del agente (`/agente`, `/agente/reservations`, `/agente/loans`,
  `/agente/inventory`) con gestión de reservas (aprobar, rechazar, iniciar,
  finalizar, cancelar), préstamos (autorizar con receptor, entregar, cancelar,
  devolver con condición) y ajuste de inventario de equipos.

- Panel de administración (`/admin`, `/admin/users`, `/admin/resources`,
  `/admin/reports`, `/admin/audit`) con métricas generales, gestión de usuarios,
  recursos, categorías, carga de imágenes, reportes exportables a CSV y auditoría.
- Carga diferida por ruta (`React.lazy` + `Suspense`), `ErrorBoundary` de
  recuperación, desplazamiento vertical en barra lateral, tablas con desplazamiento
  horizontal contenido, bloqueo de desplazamiento en diálogos abiertos y soporte
  para `prefers-reduced-motion: reduce`.

Todas las rutas funcionales del plan ya están conectadas a los contratos de la
API, manteniendo la separación estricta entre agente y administrador. No se
presentan datos ficticios como reales. El visitante sin tokens puede navegar por
las rutas públicas aunque la API esté detenida.

## Reglas de sesión y permisos

`sessionStorage['siare.session']` contiene únicamente access token, refresh token
y fecha de vencimiento. Se conserva al recargar en esa pestaña; no se crea un
almacenamiento compartido entre todas las pestañas. Si el navegador bloquea el
almacenamiento, la sesión funciona en memoria hasta recargar. No se guardan
contraseñas ni roles del usuario. El tema continúa en `localStorage` por separado.

La identidad, el rol y `tipo_usuario` se leen de la API; nunca se usan permisos
guardados por la demo ni se deduce el rol de los campos de un JWT. Los tokens
guardados no habilitan una ruta privada sin consultar primero al servidor.

| Ruta | Acceso |
| --- | --- |
| `/`, `/espacios`, `/espacios/:id`, `/equipos`, `/equipos/:id` | Público |
| `/account/*` (`/account/reservations`, `/account/loans`) | Cualquier usuario autenticado |
| `/agente/*` (`/agente/reservations`, `/agente/loans`, `/agente/inventory`) | Solo `agente` |
| `/admin/*` (`/admin/users`, `/admin/resources`, `/admin/reports`, `/admin/audit`) | Solo `administrador` |
| `/login`, `/register` | Visitantes; con sesión redirigen al inicio del rol |
| `/forgot-password` | Público; respuesta genérica sin enumerar correos |
| `/reset-password` | Solo con enlace de recuperación válido; no inicia sesión |

Sin sesión, `ProtectedRoute` redirige a `/login` conservando `state.from` con ruta,
consulta y fragmento. Con un rol distinto al requerido, redirige a `/espacios`,
`/agente` o `/admin` según el rol verificado. Admite varios roles mediante
`roles?: readonly Role[]`. Un administrador no hereda las operaciones del agente.
El tipo institucional se muestra como etiqueta y no concede permisos adicionales.

Durante una verificación pendiente no se renderiza el contenido privado. Ante
un error temporal se bloquea ese contenido, se conservan los tokens y se permite
reintentar. Un 401 de una petición de la sesión actual limpia la sesión; también
lo hacen los 403 de cuenta inactiva o perfil inexistente. Un 403 de permisos no
cierra una sesión válida.

La renovación se programa 30 segundos antes del vencimiento y se agrupan las
renovaciones simultáneas. Al volver a la pestaña se verifica la identidad otra vez.
Las respuestas tardías de una sesión anterior no restauran ni invalidan una sesión
posterior. El cierre borra inmediatamente la sesión local; si el servidor no puede
confirmar su revocación, se informa que otras sesiones podrían seguir abiertas.

La protección del frontend controla la navegación. La API vuelve a comprobar
identidad y permisos en cada operación; sigue siendo la autoridad de acceso.

## Tecnologías y versiones

React 18 y TypeScript 5.5 para componentes tipados; Tailwind 3 para los estilos;
React Router para navegar sin recargar; Axios para HTTP; TanStack Query para caché
y mutaciones; `react-day-picker` y `date-fns` para el calendario mensual; Lucide para
iconos SVG. Se usa la familia `Inter, Segoe UI, Arial, sans-serif` según las fuentes
instaladas, sin descargas de fuentes, fotografías ni imágenes generadas.

Se ajustaron dos versiones del documento al crear esta base desde cero:

- Vite **6.4.6**, en lugar de 5, porque la rama 5 ya no recibe parches. Véase la
  [política oficial de versiones](https://vite.dev/releases).
- React Router **7.18.7**, en lugar de 6, para corregir las alertas de seguridad
  detectadas durante la instalación. La rama 6 aparece afectada en los avisos de
  [redirección](https://github.com/advisories/GHSA-7m2v-44vx-v55w) y
  [procesamiento de rutas](https://github.com/advisories/GHSA-x8j4-g9rr-8j87).
  Se utiliza en modo declarativo, compatible con React 18.

Las versiones resueltas se conservan en `package-lock.json`, incluyendo las
bibliotecas de consultas (`@tanstack/react-query` 5.108.6) y calendario
(`react-day-picker` 9.11.1 y `date-fns` 4.4.0) añadidas en el paso 4 sin alertas
de `npm audit`.

## Conexión con el backend

El servidor de desarrollo de Vite ya reserva `/api/*` como proxy hacia
`http://127.0.0.1:4001/*`. Por ejemplo, `/api/health` corresponde a `/health`.
El backend se ejecuta por separado siguiendo `../backend/README.md`.

Para las sesiones reales, configura `FRONTEND_URL=http://127.0.0.1:5152`
y agrega `http://127.0.0.1:5152` a `CORS_ORIGIN` en `backend/.env`. Registra las
redirecciones necesarias en Supabase según la guía del backend.

El proxy pertenece al servidor de desarrollo. El despliegue final necesitará su
propio proxy `/api`; `dist/` y `preview` no levantan el backend. Nunca copies claves
privadas de Supabase al frontend ni a variables `VITE_*`.

## Archivos generados y validación

`npm test` compila y ejecuta 55 pruebas con el runner nativo de Node y un servidor
HTTP aislado; no requiere Supabase, SQL ni archivos de usuarios. Cubren contratos
HTTP, tokens adulterados o incompletos, vencimiento, renovación automática y
concurrente, 401/403, fallos temporales, reintento, falta de almacenamiento,
StrictMode, respuestas tardías después de cambiar o cerrar sesión, validación de
los formularios de acceso y reserva, destinos internos por rol, procesamiento de
enlaces de correo, franjas y calendario institucional (`America/Mazatlan`),
alternativas ante conflictos y rutas de catálogo y reservas.

`node_modules/` contiene dependencias necesarias para ejecutar y compilar; se
reconstruye con `npm ci`. `dist/` es el resultado de `npm run build`. Ambas carpetas
están excluidas de Git. `.test-build/` contiene únicamente la compilación temporal
de las pruebas y también se excluye. No se crea una carpeta de caché npm en el proyecto.

Verificado en Chrome: navegación, recarga de rutas directas, tema persistente,
sincronización entre pestañas, funcionamiento sin almacenamiento, menú y teclado,
contraste de textos principales y botones, y ausencia de desbordamiento horizontal
a 320, 390, 768, 1024 y 1440 px. Se revisaron capturas de escritorio y móvil; las
capturas y el script de comprobación no forman parte del proyecto.

El paso 3 se verificó en Chrome con respuestas simuladas de la API: errores de
ingreso sin perder los campos, destino protegido, registro y confirmación por
correo, reenvío, correo duplicado, enlaces de confirmación y recuperación válidos,
vencidos o rechazados, limpieza de tokens, botón para mostrar la contraseña y
formularios móviles sin desbordamiento. Los 16 escenarios pasan; las capturas y el
guion de comprobación no forman parte del proyecto.

En los pasos 4 a 8 se validaron los contratos HTTP, utilidades de fechas/franjas,
validación de formularios de reserva y préstamo, servicios del agente y
administración, exportación CSV segura, carga diferida y compilación de producción
(`npm test` con 55 pruebas, `npm run build` y `npm audit` con 0 alertas). La
verificación visual en Chrome de los pasos 4 a 8 quedó pendiente por no estar
activa la depuración remota de Chrome, y la conexión real sigue pendiente de
configurar Supabase Auth/Storage y sus redirecciones.
