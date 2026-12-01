import path from 'node:path';
import fs from 'node:fs';
import express, { type Express } from 'express';
import session from 'express-session';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import connectPgSimple from 'connect-pg-simple';
import { env } from './config';
import { pool } from './db/pool';
import { locals } from './middleware/locals';
import { csrfProtection, csrfTokenExposer, assertMultipartCsrf } from './middleware/csrf';
import { notFound, errorHandler } from './middleware/error';
import { getCartCount } from './services/cart';
import { getWishlistCount } from './services/wishlist';
import { configureViews } from './lib/views';
import registerWebRoutes from './routes/web';
import registerApiRoutes from './routes/api';
import registerAdminRoutes from './routes/admin';

export function createApp(): Express {
  const app = express();
  const PgSession = connectPgSimple(session);

  app.set('trust proxy', env.trustProxy);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          // Tailwind utilities are compiled at build time; a tiny inline style
          // allowance is needed for dynamic width/height style attributes.
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'"],
          connectSrc: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'self'", 'https://*.e2b.app'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );

  app.use(cookieParser());
  app.use(express.urlencoded({ extended: true, limit: '256kb' }));
  app.use(express.json({ limit: '256kb' }));

  app.use(
    session({
      store: new PgSession({ pool, tableName: 'sessions', createTableIfMissing: false }),
      name: 'smc.sid',
      secret: env.sessionSecret,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.cookieSecure,
        maxAge: env.sessionMaxAgeHours * 60 * 60 * 1000,
      },
    }),
  );

  // Static assets
  app.use(
    '/assets',
    express.static(path.join(env.paths.public, 'assets'), {
      maxAge: env.isProduction ? '30d' : 0,
      dotfiles: 'ignore',
    }),
  );
  app.use('/favicon.ico', express.static(path.join(env.paths.public, 'assets/images/favicon.svg')));

  // QA-only: the screenshot tool writes a temporary sheet into public/.
  if (!env.isProduction) {
    app.get('/__packshots.html', (_req, res) => {
      const file = path.join(env.paths.public, '__packshots.html');
      if (!fs.existsSync(file)) return res.status(404).end();
      res.sendFile(file);
    });
  }

  // Global helpers + CSRF
  app.use(csrfProtection);
  app.use(csrfTokenExposer);
  app.use(locals);

  // Populate cart/wishlist badges on every HTML request (cheap indexed queries)
  app.use(async (req, res, next) => {
    if (!req.accepts('html') || req.path.startsWith('/api/')) return next();
    try {
      res.locals.cartCount = await getCartCount(req);
      res.locals.wishlistCount = req.session.user ? await getWishlistCount(req.session.user.id) : 0;
    } catch {
      /* badges are cosmetic — never block rendering */
    }
    next();
  });

  // Rate limits
  const generalLimiter = rateLimit({
    windowMs: 60_000,
    limit: env.rateLimit.general,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: (req) => req.path.startsWith('/assets'),
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: env.rateLimit.auth,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: 'Too many attempts. Please wait a few minutes and try again.',
  });
  const writeLimiter = rateLimit({
    windowMs: 60_000,
    limit: env.rateLimit.write,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  });

  app.use(generalLimiter);
  app.use(['/login', '/register', '/forgot-password'], authLimiter);
  app.use((req, res, next) => (req.method === 'GET' ? next() : writeLimiter(req, res, next)));

  configureViews(app);

  registerWebRoutes(app);
  registerApiRoutes(app);
  registerAdminRoutes(app);

  // Any multipart write that skipped per-route verification is rejected here.
  app.use(assertMultipartCsrf);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
