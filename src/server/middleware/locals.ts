import type { Request, Response, NextFunction } from 'express';
import type { OrderStatus } from '../../shared/types';
import { ORDER_STATUS_LABELS, STOCK_LABELS, stockState } from '../../shared/types';
import { formatPKR, formatDate, formatDateTime, effectivePrice, discountPercent } from '../../shared/format';
import { env } from '../config';

import type { SessionUser } from '../../shared/types';
export type { SessionUser };



declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Locals {
      user: SessionUser | null;
      isAdmin: boolean;
      cartCount: number;
      wishlistCount: number;
      flashes: { type: 'success' | 'error' | 'info'; message: string }[];
      flash: (type: 'success' | 'error' | 'info', message: string) => void;
      currentPath: string;
      query: Record<string, unknown>;
      store: typeof env.store;
      config: { storeName: string; year: number; whatsappLink: string; baseUrl: string };
      formatPKR: typeof formatPKR;
      formatDate: typeof formatDate;
      formatDateTime: typeof formatDateTime;
      effectivePrice: typeof effectivePrice;
      discountPercent: typeof discountPercent;
      stockState: typeof stockState;
      STOCK_LABELS: typeof STOCK_LABELS;
      ORDER_STATUS_LABELS: typeof ORDER_STATUS_LABELS;
      csrfToken: string;
      adminNav: { href: string; label: string; icon: string; active: boolean }[];
      pageTitle: string;
      metaDescription: string;
      canonicalUrl: string;
      jsonLd: unknown[];
      bodyClass: string;
      orderStatusLabel: (s: OrderStatus) => string;
    }
  }
}

export function locals(req: Request, res: Response, next: NextFunction): void {
  res.locals.user = (req.session.user as SessionUser | undefined) ?? null;
  res.locals.isAdmin = res.locals.user?.role === 'admin' || res.locals.user?.role === 'staff';
  res.locals.cartCount = 0;
  res.locals.wishlistCount = 0;
  res.locals.flashes = req.session.flash ?? [];
  delete req.session.flash;
  res.locals.flash = (type: 'success' | 'error' | 'info', message: string) => {
    req.session.flash = req.session.flash ?? [];
    req.session.flash.push({ type, message });
  };
  res.locals.currentPath = req.path;
  res.locals.query = { ...req.query } as Record<string, unknown>;
  res.locals.store = env.store;
  res.locals.config = {
    storeName: env.store.name,
    year: new Date().getFullYear(),
    whatsappLink: `https://wa.me/${env.store.whatsapp}`,
    baseUrl: env.publicBaseUrl,
  };
  res.locals.formatPKR = formatPKR;
  res.locals.formatDate = formatDate;
  res.locals.formatDateTime = formatDateTime;
  res.locals.effectivePrice = effectivePrice;
  res.locals.discountPercent = discountPercent;
  res.locals.stockState = stockState;
  res.locals.STOCK_LABELS = STOCK_LABELS;
  res.locals.ORDER_STATUS_LABELS = ORDER_STATUS_LABELS;
  res.locals.orderStatusLabel = (s: OrderStatus) => ORDER_STATUS_LABELS[s] ?? s;
  res.locals.csrfToken = (req.session as unknown as { csrfToken?: string }).csrfToken ?? '';
  res.locals.adminNav = [];
  res.locals.pageTitle = env.store.name;
  res.locals.metaDescription =
    'Shaheen Medical Centre — medicines, personal care and everyday health essentials in Shinkiari, Mansehra.';
  res.locals.canonicalUrl = `${env.publicBaseUrl}${req.path}`;
  res.locals.jsonLd = [];
  res.locals.bodyClass = '';
  next();
}
