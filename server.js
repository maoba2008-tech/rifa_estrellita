'use strict';
require('dotenv').config({ quiet: true });
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const { MongoClient } = require('mongodb');

/* ================= Configuración (variables de entorno) ================= */
const env = process.env;
const isProd = env.NODE_ENV === 'production';
const digits = (v) => String(v || '').replace(/\D/g, '');

const missing = ['ADMIN_USER', 'ADMIN_PASSWORD'].filter((k) => !(env[k] || '').trim());
if (isProd) ['MONGODB_URI', 'SESSION_SECRET'].forEach((k) => !env[k] && missing.push(k));
if (missing.length) {
  console.error('Faltan variables de entorno: ' + missing.join(', '));
  process.exit(1);
}
if (isProd && env.ADMIN_PASSWORD.length < 8) {
  console.error('ADMIN_PASSWORD debe tener al menos 8 caracteres.');
  process.exit(1);
}

const ADMIN_USER = env.ADMIN_USER.trim();
const ADMIN_PASSWORD = env.ADMIN_PASSWORD;
const SESSION_SECRET = env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOTAL = 100; // números 00 al 99

// Lo que se publica en /api/config (nada secreto)
const RAFFLE = {
  title: env.RIFA_TITULO || 'Rifa Solidaria',
  cause: env.RIFA_CAUSA || 'Para tratamiento de Estrellita!',
  prize: env.RIFA_PREMIO || '50 mil colones',
  drawDate: env.RIFA_FECHA_SORTEO || '2026-12-13',
  rule:
    env.RIFA_REGLA ||
    'El número ganador es el que coincida con las dos últimas cifras del premio mayor de la Lotería Nacional del 13 de diciembre.',
  price: Number(env.RIFA_PRECIO) || 0,
  sinpeNumber: digits(env.SINPE_NUMERO || '64155533'),
  sinpeName: env.SINPE_NOMBRE || 'Diana Maria Quesada Sandi',
};

/* ================= Base de datos ================= */
const blank = (number) => ({ number, sold: false, paid: false, buyerName: '', phone: '', updatedAt: null });

// MongoDB Atlas
async function mongoStore(uri, dbName) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  await client.connect();
  const col = client.db(dbName).collection('numbers');
  await col.createIndex({ number: 1 }, { unique: true });
  // Crea los 100 números la primera vez; si ya existen no toca nada.
  await col.bulkWrite(
    Array.from({ length: TOTAL }, (_, number) => {
      const { number: _n, ...rest } = blank(number);
      return { updateOne: { filter: { number }, update: { $setOnInsert: rest }, upsert: true } };
    }),
    { ordered: false }
  );
  return {
    kind: 'MongoDB',
    all: () => col.find({}, { projection: { _id: 0 } }).sort({ number: 1 }).toArray(),
    async update(number, patch) {
      const res = await col.findOneAndUpdate(
        { number },
        { $set: { ...patch, updatedAt: new Date() } },
        { returnDocument: 'after', projection: { _id: 0 } }
      );
      return res && res.value !== undefined ? res.value : res;
    },
    close: () => client.close(),
  };
}

// Memoria: solo para probar en tu computadora sin MongoDB
function memoryStore() {
  const items = Array.from({ length: TOTAL }, (_, i) => blank(i));
  return {
    kind: 'memoria',
    all: async () => items.map((x) => ({ ...x })),
    async update(number, patch) {
      Object.assign(items[number], patch, { updatedAt: new Date() });
      return { ...items[number] };
    },
    close: async () => {},
  };
}

/* ================= Sesión del administrador ================= */
const COOKIE = 'rifa_admin';
const cookieOpts = { httpOnly: true, sameSite: 'strict', secure: isProd, path: '/' };
const sha = (v) => crypto.createHash('sha256').update(String(v)).digest();
const same = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));

function isAuthed(req) {
  try {
    jwt.verify((req.cookies || {})[COOKIE] || '', SESSION_SECRET, { algorithms: ['HS256'] });
    return true;
  } catch {
    return false;
  }
}
const requireAdmin = (req, res, next) =>
  isAuthed(req) ? next() : res.status(401).json({ error: 'Sesión no válida.' });

const clean = (v, max) =>
  String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/* ================= Servidor ================= */
// Solo estos archivos se sirven al navegador (así server.js y .env nunca quedan expuestos).
const FILES = {
  '/': 'index.html', '/index.html': 'index.html',
  '/admin': 'admin.html', '/admin.html': 'admin.html',
  '/base.css': 'base.css', '/site.css': 'site.css', '/admin.css': 'admin.css',
  '/app.js': 'app.js', '/admin.js': 'admin.js',
  '/estrellita.jpg': 'estrellita.jpg', '/favicon.svg': 'favicon.svg',
};

function createApp(store) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Render va detrás de un proxy

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'", 'https://fonts.googleapis.com'],
          'font-src': ['https://fonts.gstatic.com'],
          'img-src': ["'self'", 'data:'],
          'connect-src': ["'self'"],
          'object-src': ["'none'"],
          'frame-ancestors': ["'none'"],
          'upgrade-insecure-requests': isProd ? [] : null,
        },
      },
    })
  );
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());

  app.get('/healthz', (req, res) => res.type('text').send('ok'));

  app.get(Object.keys(FILES), (req, res) => {
    const file = FILES[req.path];
    if (file.endsWith('.html')) {
      res.set('Cache-Control', file === 'admin.html' ? 'no-store' : 'no-cache');
      if (file === 'admin.html') res.set('X-Robots-Tag', 'noindex, nofollow');
    } else {
      res.set('Cache-Control', 'public, max-age=3600');
    }
    res.sendFile(path.join(__dirname, file));
  });

  app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/admin', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  // ---- Público ----
  app.get('/api/config', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(RAFFLE);
  });

  // Solo número y si está vendido: nombre, teléfono y pago NUNCA salen por aquí.
  app.get('/api/numbers', async (req, res, next) => {
    try {
      const items = await store.all();
      res.set('Cache-Control', 'no-store');
      res.json({ numbers: items.map((i) => ({ number: i.number, sold: !!i.sold })) });
    } catch (err) {
      next(err);
    }
  });

  // ---- Administrador ----
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' },
  });

  app.post('/api/admin/login', loginLimiter, (req, res) => {
    const { user, password } = req.body || {};
    const okUser = same(user || '', ADMIN_USER); // se evalúan ambos para no filtrar cuál falló
    const okPass = same(password || '', ADMIN_PASSWORD);
    if (!(okUser && okPass)) return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
    const token = jwt.sign({ role: 'admin' }, SESSION_SECRET, { algorithm: 'HS256', expiresIn: '12h' });
    res.cookie(COOKIE, token, { ...cookieOpts, maxAge: 12 * 3600 * 1000 });
    res.json({ ok: true });
  });

  app.post('/api/admin/logout', (req, res) => {
    res.clearCookie(COOKIE, cookieOpts);
    res.json({ ok: true });
  });

  app.get('/api/admin/session', (req, res) => res.json({ authenticated: isAuthed(req) }));

  app.get('/api/admin/numbers', requireAdmin, async (req, res, next) => {
    try {
      res.json({ numbers: await store.all() });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/admin/numbers/:n', requireAdmin, async (req, res, next) => {
    try {
      const number = Number(req.params.n);
      if (!Number.isInteger(number) || number < 0 || number >= TOTAL) {
        return res.status(400).json({ error: 'El número debe estar entre 00 y 99.' });
      }
      const body = req.body || {};
      const sold = body.sold === true;
      // Si el número queda disponible, se borra todo lo del comprador.
      const updated = await store.update(number, {
        sold,
        paid: sold && body.paid === true,
        buyerName: sold ? clean(body.buyerName, 80) : '',
        phone: sold ? clean(body.phone, 30).replace(/[^\d+\-\s()]/g, '') : '',
      });
      if (!updated) return res.status(404).json({ error: 'Número no encontrado.' });
      res.json({ number: updated });
    } catch (err) {
      next(err);
    }
  });

  app.use((req, res) =>
    req.path.startsWith('/api') ? res.status(404).json({ error: 'No encontrado.' }) : res.status(404).type('text').send('No encontrado')
  );

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Solicitud inválida.' });
    console.error(err);
    res.status(500).json({ error: 'Error del servidor. Inténtalo de nuevo.' });
  });

  return app;
}

(async () => {
  const store = env.MONGODB_URI ? await mongoStore(env.MONGODB_URI, env.MONGODB_DB || 'rifa') : memoryStore();
  console.log(store.kind === 'MongoDB' ? 'Conectado a MongoDB.' : '⚠ Sin MONGODB_URI: usando memoria (los datos se pierden al reiniciar).');
  const port = Number(env.PORT) || 3000;
  const server = createApp(store).listen(port, () => console.log('Rifa en http://localhost:' + port));
  const stop = async () => {
    server.close();
    await store.close();
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
})().catch((err) => {
  console.error('No se pudo iniciar:', err.message);
  process.exit(1);
});
