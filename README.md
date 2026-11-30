# Rifa Solidaria · Estrellita

Node.js + Express + MongoDB Atlas. Página pública en `/` y modo administrador en `/admin`.

## Archivos
```
server.js       servidor, API, base de datos y login del admin
index.html      página pública      (base.css + site.css + app.js)
admin.html      modo administrador  (base.css + admin.css + admin.js)
estrellita.jpg, favicon.svg
render.yaml     configuración para Render (opcional)
```

## Probar en tu computadora
```bash
npm install
cp .env.example .env   # edita ADMIN_USER, ADMIN_PASSWORD y MONGODB_URI
npm start              # http://localhost:3000
```

## GitHub
```bash
git init && git add . && git commit -m "Rifa solidaria"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/rifa-solidaria.git
git push -u origin main
```
`.gitignore` evita subir `node_modules` y `.env`. **Nunca escribas la contraseña de MongoDB dentro de los archivos del proyecto.**

## MongoDB Atlas
En **Network Access** agrega `0.0.0.0/0` (Render gratis no tiene IP fija). La app crea sola la base `rifa` con los 100 números.

## Render
**New + → Web Service** → tu repo de GitHub. Build: `npm ci` · Start: `npm start` · Health check: `/healthz`.
En **Environment** agrega:

| Variable | Valor |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | tu cadena de Atlas, con la contraseña real |
| `ADMIN_USER` | usuario del administrador |
| `ADMIN_PASSWORD` | contraseña de 8 o más caracteres |
| `SESSION_SECRET` | un texto largo y aleatorio |

Opcionales: `RIFA_PREMIO`, `RIFA_FECHA_SORTEO`, `RIFA_CAUSA`, `SINPE_NUMERO`, `SINPE_NOMBRE`, `RIFA_PRECIO`, `RIFA_REGLA`.
