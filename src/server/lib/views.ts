import path from 'node:path';
import express, { type Express } from 'express';
import { icon } from './icons';
import { env } from '../config';

/**
 * View engine helpers. EJS + Express are used so the server can render real
 * server-side HTML (no frontend framework, per the project constraints).
 */
export function configureViews(app: Express): void {
  app.set('view engine', 'ejs');
  app.set('views', env.paths.views);
  app.engine('ejs', require('ejs').__express);
  // Express 4 render options: pages opt into a layout by name.
  app.locals.layout = 'layouts/main';
  app.locals.icon = icon;
  app.locals.storeName = env.store.name;
  app.locals.baseUrl = env.publicBaseUrl;

  // static assets are served by express.static in app.ts
  app.use('/assets', express.static(path.join(env.paths.public, 'assets'), { maxAge: '30d', immutable: false }));
}
