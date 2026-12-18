# DateOs — Cambios de la revisión de diciembre de 2026

Se corrigieron los 12 problemas del informe de revisión. El nombre quedó
unificado como **DateOs** en código, documentos y manifiesto (fuera las
capturas viejas de «AlertaVE» y el ZIP original con `.grok/`, `.vercel/`,
capturas y artefactos).

## 1. Ingreso: Google opcional + código de recuperación

- **Google vía Better Auth**, activado solo si existen
  `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`. El servidor detecta las
  credenciales (`getAuthOptions`) y el botón «Continuar con Google» solo
  aparece entonces. Sin credenciales, nada se rompe: sigue usuario +
  contraseña.
- Cómo crear las credenciales: en Google Cloud Console → APIs y servicios
  → Credenciales → Crear credenciales → ID de cliente de OAuth → Aplicación
  web. URI de redirección autorizada:
  `https://TU-DOMINIO/api/auth/callback/google`
  (y `http://localhost:8080/api/auth/callback/google` para probar local).
  Copia el ID y el secreto a las variables de entorno. No hay credenciales
  inventadas en el código.
- **Código de recuperación** para cuentas de usuario + contraseña: al crear
  la cuenta se genera un código `XXXX-XXXX-XXXX` que se muestra **una sola
  vez** (con botón de copiar). En la base solo se guarda su hash SHA-256
  (tabla `recovery_codes`). En la pantalla de ingreso, «Olvidé mi
  contraseña» pide usuario + código + clave nueva; el código se quema al
  usarse, se cierran las sesiones abiertas y se bloquea tras 5 intentos
  fallidos. Desde el perfil se puede generar uno nuevo (invalida el
  anterior).
- Aviso honesto: las cuentas de usuario + contraseña usan un correo interno
  inventado, así que **no hay recuperación por correo**. Si la persona
  pierde la clave y el código, esa cuenta no se puede recuperar; por eso se
  recomienda Google cuando esté configurado.

## 2. Verde con 3 confirmaciones

Antes hacían falta 10. Ahora: 🔴 0, 🟡 1–2, 🟢 3 o más confirmaciones
independientes. La regla vive en `src/lib/report-logic.ts` y los textos de
la interfaz se actualizaron.

## 3. Expiración y cierre de reportes

- Vida útil por categoría desde la creación: **tráfico 6 h, seguridad 12 h,
  electricidad/agua/telecom 48 h, aseo/otros 72 h**.
- **Cierre por resolución:** con 3 o más votos «ya no ocurre» que superen a
  las confirmaciones, el reporte se cierra (`closed_at`).
- Expirados, cerrados y ocultos **no salen en el mapa** ni aceptan votos.
- Migración nueva `migrations/0003_correcciones.sql`, idempotente: añade
  `expires_at`, `closed_at`, `hidden_at` a `reports` (rellenando la
  expiración de los reportes existentes según su categoría), crea
  `report_flags` y `recovery_codes` e índices. No borra datos.

## 4. Reputación real

Ya no es 3.0 fijo. Se calcula en `computeReputation`
(`src/lib/report-logic.ts`), acotada 0–5: parte de 3.0, sube con las
confirmaciones recibidas (+0.08 c/u, tope +1.4) y los reportes que llegan
a verde (+0.15 c/u, tope +0.6); baja −0.5 por cada reporte oculto por
denuncias y un poco por reportes cerrados sin haber sido confirmados. Se
recalcula al crear, votar, denunciar, borrar y al abrir el propio perfil
(así los perfiles viejos se corrigen solos).

## 5. Anti-spam y moderación

Validado en el servidor, por usuario y hora: **máximo 5 reportes, 30 votos
y 10 denuncias**.
- **Borrar reporte propio** desde el detalle (con confirmación).
- **Denunciar reporte ajeno** desde el detalle (falso / ofensivo / spam /
  otro). Una denuncia por persona y reporte; con **3 denuncias de personas
  distintas el reporte se oculta** del mapa y solo lo sigue viendo su
  dueño. Denunciar también afecta la reputación del autor si se oculta.

## 6. Fotos y avatar

- Validación estricta en el servidor (`src/lib/image-validation.ts`): solo
  data URL **JPEG, PNG o WebP** cuya firma real de bytes coincida con el
  tipo declarado, con límite de tamaño. Aplica a foto de reporte y avatar.
- **Vercel Blob opcional:** si existe `BLOB_READ_WRITE_TOKEN`, la imagen se
  sube a Blob y en Postgres solo queda la URL (recomendado en producción:
  crea un Blob store en Vercel y copia el token). Sin token, queda el data
  URL ya validado dentro de Postgres como fallback para desarrollo.
- El avatar también acepta la URL https de la foto de Google.

## 7. Privacidad de ubicación

Quien no es dueño del reporte solo recibe coordenadas **redondeadas a 3
decimales (~100 m)**, tanto en la lista del mapa como en el detalle, con el
texto «Zona aproximada». El punto exacto solo lo ve su dueño. El formulario
de creación también muestra la zona aproximada que se hará pública.

## 8. Mapa con agrupación y priorización

- **Clustering por rejilla según zoom** (`clusterByGrid`): pines cercanos se
  muestran como un círculo con contador; tocarlo acerca el mapa. A zoom 17+
  no se agrupa y el reporte seleccionado siempre va individual.
- La consulta trae hasta **500** reportes activos de la zona, priorizando
  los confirmados (verde), luego por confirmaciones y recencia.

## 9. GPS y selector de ciudades

- Si el GPS falla o se niega, aparece un **aviso visible**: el mapa parte de
  Caracas solo como referencia. Ya no se asume esa ubicación en silencio.
- **Buscador/selector de ciudades** venezolanas principales (Caracas,
  Maracaibo, Valencia, Barquisimeto, Maracay, Ciudad Guayana, Puerto Ordaz,
  San Félix, Barcelona, Puerto La Cruz, Maturín, San Cristóbal, Mérida,
  Cumaná, Barinas, Ciudad Bolívar, Punto Fijo, Los Teques, Guarenas,
  Upata) para centrar el mapa, con botón para reintentar el GPS.
- En el formulario, si la ubicación es la predeterminada sin confirmar, hay
  que marcar una casilla de confirmación antes de publicar: nadie publica
  en Caracas por accidente.

## 10. Limpieza del proyecto

- Fuera `.grok/`, `.vercel/`, `.tanstack/`, `screenshots/`, `artifacts/`,
  el informe, el ZIP original y la carpeta duplicada `migrations/auth/`.
- Dependencias podadas en `package.json`: se quitaron las no importadas
  (la mayoría de Radix, react-hook-form, @hookform/resolvers, cmdk,
  recharts, react-day-picker, react-resizable-panels, @tanstack/react-table,
  tw-animate-css, zod, jose, etc.). Se conservaron las que usan el código y
  la configuración de build (TanStack, Tailwind, Nitro, Leaflet, Better
  Auth, pg, PGLite, kysely, vaul, sonner, zustand, date-fns…) y se añadió
  `@vercel/blob`. `package-lock.json` se regeneró con `npm install`.

## 11. Pruebas

`npm test` corre `node:test` sobre la lógica pura: estados por
confirmaciones, expiración por categoría, cierre por votos, reputación,
redondeo de coordenadas, clustering y validación de imágenes, además del
test que ya existía de la puerta de ingreso. **18 pruebas, todas verdes.**

## 12. Detalles

- Chips y botones pequeños con altura táctil mínima de **44 px**.
- Iconos **PNG 192×192 y 512×512** generados en `public/` y registrados en
  el manifiesto PWA (incluido propósito maskable); el icono de Apple
  apunta al PNG.
- Nombre DateOs consistente en toda la interfaz y documentos.

## Scripts y verificación

- `npm run build` ahora **solo compila** (Vite + Nitro). Antes también
  migraba la base, lo que era peligroso fuera de Vercel.
- `npm run build:vercel` = `npm run db:migrate && vite build`. El
  `vercel.json` ya lo usa, así el despliegue aplica las migraciones
  pendientes antes de compilar.
- Verificado en esta copia: `npm install --ignore-scripts`,
  `npm run typecheck` ✅, `npm test` ✅ (18/18), `npm run build` ✅,
  `npm run lint` sin errores (2 avisos preexistentes) y arranque local con
  PGLite: la página responde 200, las migraciones (incluida la 0003)
  aplican y el registro de usuario funciona.
- No verificado: ingreso real con Google y subida real a Vercel Blob
  (necesitan tus credenciales) y el despliegue en Vercel/Neon.

## Qué necesitas para desplegar

1. Variables en Vercel: `DATABASE_URL` (Neon), `BETTER_AUTH_SECRET`
   (aleatorio, 32+ caracteres) y `BETTER_AUTH_URL` (tu dominio).
2. Opcional Google: `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` con la URI
   de redirección de arriba.
3. Opcional fotos: crea un Blob store en Vercel y pon
   `BLOB_READ_WRITE_TOKEN`.
4. Deploy: el build de Vercel aplica solo la migración
   `0003_correcciones.sql` (idempotente, no borra datos). Si prefieres
   aplicarla a mano antes: `DATABASE_URL=... npm run db:migrate`.
