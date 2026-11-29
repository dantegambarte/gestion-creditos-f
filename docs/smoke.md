# Smoke test post-deploy

Verifica en segundos que un deploy responde. La URL nunca se escribe en el repo (es público): llega por variable de entorno.

## Correr localmente

```bash
SMOKE_BASE_URL=https://tu-dominio npm run smoke
# API en otro host (opcional; por defecto ${SMOKE_BASE_URL}/api):
SMOKE_API_URL=https://tu-api/api SMOKE_BASE_URL=https://tu-dominio npm run smoke
```

Sale con código `0` si todo pasa y `1` con el motivo de cada fallo. Imprime sólo paths, nunca la URL completa.

Tests de las funciones puras (sin red): `npm run test:smoke`.

## Configurar el secret

GitHub → Settings → Secrets and variables → Actions → New repository secret:

- `SMOKE_BASE_URL` (obligatorio): URL base del frontend, sin barra final.
- `SMOKE_API_URL` (opcional): URL base de la API si no es `${SMOKE_BASE_URL}/api`.

Ejecutar desde Actions → **Smoke** → Run workflow. El deploy puede reutilizarlo con `uses: ./.github/workflows/smoke.yml` y `secrets: inherit`. Si el secret falta, el job falla con un error explícito.

## Qué verifica cada check

| Check | Qué significa si falla |
|---|---|
| `login` | `/login` no responde 200 con el shell de Angular (`<app-root`). |
| `protected-route` | `/admin/dashboard` redirige (3xx) o devuelve "Redirecting" en vez del shell CSR (regresión de #133). |
| `api-health` | `/api/health` no responde 200 o reporta `ok: false` (backend o DB caídos). |
| `asset-js` / `asset-css` | Un bundle JS o CSS referenciado en `/login` no carga o tiene content-type incorrecto. |
