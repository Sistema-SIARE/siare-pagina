# Frontend de SIARE

Paso 1 del plan: base React, tokens de color, Tailwind y layout institucional.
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
npm run build
npm run preview
```

`build` comprueba TypeScript y genera `dist/`; `preview` permite revisar esa
compilación local en el puerto 5152. Detén `dev` antes de usar `preview`.

## Alcance de este paso

- Inicio, navegación, indicador de sección activa y página de dirección desconocida.
- Menú móvil con cierre mediante Escape, foco contenido y cierre al cambiar de ruta.
- Tema persistente, sincronización entre pestañas y alternativa si el almacenamiento
  está bloqueado. No se guardan cuentas ni datos del sistema.
- Tokens semánticos en `src/styles/tokens.css`, expuestos a Tailwind en
  `tailwind.config.js`; estilos compartidos en `src/styles/index.css`.
- Layout público reutilizable en `src/components/layout/PublicShell.tsx`.

Las rutas de espacios, equipos, solicitudes y acceso muestran un aviso de próxima
disponibilidad. Los formularios, catálogos, calendario, sesión y permisos se
implementarán en sus fases; esta entrega todavía no consulta ni modifica la API.
No se presentan existencias, reservas o usuarios ficticios como datos reales.

## Tecnologías y versiones

React 18 y TypeScript 5.5 para componentes tipados; Tailwind 3 para los estilos;
React Router para navegar sin recargar; Lucide para iconos SVG. Se usa la familia
`Inter, Segoe UI, Arial, sans-serif` según las fuentes instaladas, sin descargas
de fuentes, fotografías ni imágenes generadas.

Se ajustaron dos versiones del documento al crear esta base desde cero:

- Vite **6.4.6**, en lugar de 5, porque la rama 5 ya no recibe parches. Véase la
  [política oficial de versiones](https://vite.dev/releases).
- React Router **7.18.7**, en lugar de 6, para corregir las alertas de seguridad
  detectadas durante la instalación. La rama 6 aparece afectada en los avisos de
  [redirección](https://github.com/advisories/GHSA-7m2v-44vx-v55w) y
  [procesamiento de rutas](https://github.com/advisories/GHSA-x8j4-g9rr-8j87).
  Se utiliza en modo declarativo, compatible con React 18.

Las versiones resueltas se conservan en `package-lock.json`. No se instalaron
todavía las bibliotecas de consultas o calendario, que se agregarán cuando se usen.

## Conexión con el backend en las siguientes fases

El servidor de desarrollo de Vite ya reserva `/api/*` como proxy hacia
`http://127.0.0.1:4001/*`. Por ejemplo, `/api/health` corresponde a `/health`.
El backend se ejecuta por separado siguiendo `../backend/README.md`.

Cuando se habilite el acceso, configura `FRONTEND_URL=http://127.0.0.1:5152`
y agrega `http://127.0.0.1:5152` a `CORS_ORIGIN` en `backend/.env`. Registra las
redirecciones necesarias en Supabase según la guía del backend.

El proxy pertenece al servidor de desarrollo. El despliegue final necesitará su
propio proxy `/api`; `dist/` y `preview` no levantan el backend. Nunca copies claves
privadas de Supabase al frontend ni a variables `VITE_*`.

## Archivos generados y validación

`node_modules/` contiene dependencias necesarias para ejecutar y compilar; se
reconstruye con `npm ci`. `dist/` es el resultado de `npm run build`. Ambas carpetas
están excluidas de Git. No se crea una carpeta de caché npm en el proyecto.

Verificado en Chrome: navegación, recarga de rutas directas, tema persistente,
sincronización entre pestañas, funcionamiento sin almacenamiento, menú y teclado,
contraste de textos principales y botones, y ausencia de desbordamiento horizontal
a 320, 390, 768, 1024 y 1440 px. Se revisaron capturas de escritorio y móvil; las
capturas y el script de comprobación no forman parte del proyecto.
