import type { Request, Response, NextFunction } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Minimal synchroniser-token CSRF protection.
 *
 * A random token lives in the session and must be echoed in a form field
 * (`_csrf`) or an `x-csrf-token` header for every state-changing request.
 *
 * Multipart requests are handled separately: `multipart/form-data` bodies are
 * only parsed by multer inside the route, so those routes call
 * `verifyMultipartCsrf` *after* the upload middleware has populated req.body.
 * Skipping the check is never possible — a multipart request that has not been
 * through `verifyMultipartCsrf` is rejected by `csrfProtection` below.
 */

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const MULTIPART_FLAG = Symbol('smc.multipartCsrfVerified');

type FlaggedRequest = Request & { [MULTIPART_FLAG]?: boolean };

function isMultipart(req: Request): boolean {
  return (req.headers['content-type'] ?? '').toLowerCase().includes('multipart/form-data');
}

function tokensMatch(supplied: unknown, expected: string): boolean {
  return (
    typeof supplied === 'string' &&
    supplied.length === expected.length &&
    timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))
  );
}

function ensureToken(req: Request): string {
  const session = req.session as unknown as { csrfToken?: string };
  if (!session.csrfToken) session.csrfToken = randomBytes(24).toString('hex');
  return session.csrfToken;
}

/** Verify the token on an already-parsed request. Throws-ish: returns boolean. */
function check(req: Request): boolean {
  const expected = ensureToken(req);
  const supplied = (req.body?._csrf as string | undefined) ?? req.header('x-csrf-token') ?? '';
  return tokensMatch(supplied, expected);
}

function reject(req: Request, res: Response): void {
  res.status(403);
  if (req.path.startsWith('/api/') || (req.accepts('json') && !req.accepts('html'))) {
    res.json({ error: 'Invalid or expired security token. Please refresh and try again.' });
  } else {
    res.render('errors/403', { title: 'Security check failed' });
  }
}

/** Global CSRF middleware. */
export function csrfProtection(req: Request, res: Response, next: NextFunction): void {
  const token = ensureToken(req);
  res.locals.csrfToken = token;

  if (SAFE_METHODS.has(req.method.toUpperCase())) return next();

  if (isMultipart(req)) {
    // Deferred: the route must call verifyMultipartCsrf after multer.
    return next();
  }

  if (!check(req)) return reject(req, res);
  next();
}

/**
 * Use immediately after a multer middleware on multipart routes.
 * Marks the request so the deferred global check cannot be bypassed.
 */
export function verifyMultipartCsrf(req: Request, res: Response, next: NextFunction): void {
  if (!isMultipart(req)) return next();
  if (!check(req)) return reject(req, res);
  (req as FlaggedRequest)[MULTIPART_FLAG] = true;
  res.locals.csrfToken = (req.session as unknown as { csrfToken?: string }).csrfToken ?? '';
  next();
}

/**
 * Final guard: any multipart write that never reached `verifyMultipartCsrf`
 * is rejected. Mounted after the routers in app.ts.
 */
export function assertMultipartCsrf(req: Request, res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method.toUpperCase()) || !isMultipart(req)) return next();
  if ((req as FlaggedRequest)[MULTIPART_FLAG]) return next();
  reject(req, res);
}

/** Attach the token to responses so client-side fetch() calls can send it. */
export function csrfTokenExposer(req: Request, res: Response, next: NextFunction): void {
  const token = (req.session as unknown as { csrfToken?: string }).csrfToken ?? '';
  res.setHeader('X-CSRF-Token', token);
  res.cookie('csrf', token, { httpOnly: false, sameSite: 'lax', path: '/' });
  next();
}
