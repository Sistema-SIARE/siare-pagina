# Backend SIARE — paso 1

Implementado el primer paso de `plan-backend.md`: tipos de dominio, store JSON,
repositorios y seed. La API HTTP y la autenticación corresponden a los pasos siguientes.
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
Estas consultas usan Auth, no tablas de Supabase. La integración de login y los
guards se implementarán en el paso 2, después de la autorización del usuario.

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
repositorios y seed idempotente. Los tests no necesitan credenciales ni red y usan
carpetas temporales independientes. No se ha probado una conexión real con Supabase.

Desde la raíz del repositorio, `python -m unittest test_server.py` comprueba que la
demo no exponga los archivos privados y que los recursos públicos sigan funcionando.
