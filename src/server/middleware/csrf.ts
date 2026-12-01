import type { Request, Response, NextFunction } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Minimal synchroniser-token CSRF protection.
 * A random token lives in the session and must be echoed in a form field
 * (`_csrf`) or an `x-csrf-token` header for every state-changing request.
 */
export function csrfProtection(req: Request, res: Response, next: NextFunction): void {
  const session = req.session as unknown as { csrfToken?: string };
  if (!session.csrfToken) session.csrfToken = randomBytes(24).toString('hex');

  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    res.locals.csrfToken = session.csrfToken;
    return next();
  }

  const supplied = (req.body?._csrf as string | undefined) ?? (req.header('x-csrf-token') ?? '');
  const expected = session.csrfToken;
  const ok =
    typeof supplied === 'string' &&
    supplied.length === expected.length &&
    timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));

  if (!ok) {
    res.status(403);
    if (req.accepts('json') && !req.accepts('html')) {
      res.json({ error: 'Invalid or expired security token. Please refresh and try again.' });
    } else {
      res.render('errors/403', { title: 'Security check failed' });
    }
    return;
  }
  res.locals.csrfToken = session.csrfToken;
  next();
}

/** Attach the token to responses so client-side fetch() calls can send it. */
export function csrfTokenExposer(req: Request, res: Response, next: NextFunction): void {
  const token = (req.session as unknown as { csrfToken?: string }).csrfToken ?? '';
  res.setHeader('X-CSRF-Token', token);
  res.cookie('csrf', token, { httpOnly: false, sameSite: 'lax', path: '/' });
  next();
}
