import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import multer from 'multer';
import { env } from '../config';

export class HttpError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function notFound(req: Request, res: Response): void {
  if (req.path.startsWith('/api/')) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  res.status(404).render('errors/404', { title: 'Page not found' });
}

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
): void {
  let status = 500;
  let message = 'Something went wrong on our side. Please try again.';
  let details: unknown;

  if (error instanceof HttpError) {
    status = error.status;
    message = error.message;
    details = error.details;
  } else if (error instanceof ZodError) {
    status = 422;
    message = error.issues[0]?.message ?? 'Please check the submitted details.';
    details = error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
  } else if (error instanceof multer.MulterError) {
    status = 400;
    message =
      error.code === 'LIMIT_FILE_SIZE'
        ? 'The uploaded file is too large.'
        : 'The upload could not be processed.';
  } else if (error instanceof Error) {
    message = env.isProduction ? message : error.message;
  }

  if (status >= 500) console.error('[error]', error);

  const wantsJson = req.path.startsWith('/api/') || (req.get('accept') ?? '').includes('application/json');
  if (wantsJson) {
    res.status(status).json({ error: message, details });
    return;
  }
  res.status(status).render('errors/error', { title: 'Error', status, message });
}
