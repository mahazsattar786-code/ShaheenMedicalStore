import 'express-session';

declare module 'express-session' {
  interface SessionData {
    user?: {
      id: number;
      fullName: string;
      email: string;
      role: 'customer' | 'admin' | 'staff';
    };
    cartKey?: string;
    couponCode?: string;
    flash?: { type: 'success' | 'error' | 'info'; message: string }[];
    returnTo?: string;
    csrfToken?: string;
    lastOrderNumber?: string;
  }
}
