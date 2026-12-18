# DateOs

Mapa de reportes comunitarios para Venezuela: electricidad, agua, aseo,
telecomunicaciones, tráfico, seguridad y otros problemas de tu zona.

- Abre directo en el mapa (Leaflet + OpenStreetMap/CARTO).
- Estados: 🔴 sin confirmar, 🟡 en confirmación, 🟢 confirmado con
  **3 confirmaciones** independientes.
- Los reportes expiran según su categoría y se cierran cuando la comunidad
  dice que ya no ocurren. La ubicación pública es una zona aproximada
  (~100 m), nunca el punto exacto de quien reporta.
- Ingreso con **Google** (si está configurado) o con **usuario y
  contraseña** + código de recuperación. No se pide teléfono.

Ver `CAMBIOS.md` para el detalle de la revisión y correcciones de
diciembre de 2026.

## Variables de entorno

Copia `.env.example` y completa:

| Variable | Uso |
|---|---|
| `DATABASE_URL` | Postgres (Neon en Vercel). Sin ella, local usa PGLite embebida |
| `BETTER_AUTH_SECRET` | Secreto aleatorio, mínimo 32 caracteres |
| `BETTER_AUTH_URL` | URL pública, ej. `https://dateos.vercel.app` |
| `GOOGLE_CLIENT_ID` | Opcional: activa el botón «Continuar con Google» |
| `GOOGLE_CLIENT_SECRET` | Opcional: secreto del cliente de Google |
| `BLOB_READ_WRITE_TOKEN` | Opcional: sube fotos/avatares a Vercel Blob en vez de guardarlas en Postgres |

## Local

```bash
npm install
cp .env.example .env
npm run dev
npm test
npm run typecheck
```

## Vercel

1. Importa el repo en [Vercel](https://vercel.com/new).
2. Framework: Vite (Nitro genera la salida de Vercel). El `vercel.json` ya
   trae el comando de build.
3. Carga las variables de entorno.
4. Deploy.

`npm run build` solo compila. En Vercel se usa `npm run build:vercel`, que
primero aplica las migraciones SQL pendientes a `DATABASE_URL`
(`npm run db:migrate`) y después compila. Las migraciones son idempotentes
y quedan registradas en la tabla `_migrations`.
