import type { Request, Response, NextFunction } from 'express';
import type { SessionUser } from '../../shared/types';

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const user = req.session.user as SessionUser | undefined;
  if (!user) {
    if (req.method === 'GET') req.session.returnTo = req.originalUrl;
    if (wantsJson(req)) {
      res.status(401).json({ error: 'Please sign in to continue.' });
    } else {
      res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
    }
    return;
  }
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const user = req.session.user as SessionUser | undefined;
  if (!user) {
    if (wantsJson(req)) {
      res.status(401).json({ error: 'Please sign in to continue.' });
    } else {
      res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
    }
    return;
  }
  if (user.role !== 'admin' && user.role !== 'staff') {
    if (wantsJson(req)) {
      res.status(403).json({ error: 'Administrator access required.' });
    } else {
      res.status(403).render('errors/403', { title: 'Administrator access required' });
    }
    return;
  }
  next();
}

export function wantsJson(req: Request): boolean {
  return req.path.startsWith('/api/') || (req.get('accept') ?? '').includes('application/json');
}
