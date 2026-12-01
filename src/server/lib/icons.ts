import { icons } from 'lucide';

type IconNode = [string, Record<string, string>];
type LucideIcon = [string, Record<string, string>, IconNode[]];

const cache = new Map<string, string>();

function toKebab(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').toLowerCase();
}

const ALIASES: Record<string, string> = {
  'shield-plus': 'ShieldPlus',
  gloves: 'Hand',
  bandage: 'Bandage',
  pill: 'Pill',
  baby: 'Baby',
  stethoscope: 'Stethoscope',
  droplets: 'Droplets',
  sparkles: 'Sparkles',
  'shopping-cart': 'ShoppingCart',
  'shopping-bag': 'ShoppingBag',
  'file-text': 'FileText',
  'package': 'Package',
  'truck': 'Truck',
  'credit-card': 'CreditCard',
  'user': 'User',
  'users': 'Users',
  'log-out': 'LogOut',
  'search': 'Search',
  'chevron-down': 'ChevronDown',
  'chevron-right': 'ChevronRight',
  'chevron-left': 'ChevronLeft',
  'arrow-right': 'ArrowRight',
  'arrow-left': 'ArrowLeft',
  'check': 'Check',
  'x': 'X',
  'plus': 'Plus',
  'minus': 'Minus',
  'trash-2': 'Trash2',
  'heart': 'Heart',
  'phone': 'Phone',
  'mail': 'Mail',
  'map-pin': 'MapPin',
  'clock': 'Clock',
  'menu': 'Menu',
  'home': 'House',
  'house': 'House',
  'layout-dashboard': 'LayoutDashboard',
  'bar-chart-3': 'ChartColumn',
  'chart-column': 'ChartColumn',
  'tag': 'Tag',
  'tags': 'Tags',
  'box': 'Box',
  'boxes': 'Boxes',
  'settings': 'Settings',
  'ticket-percent': 'TicketPercent',
  'ticket': 'Ticket',
  'star': 'Star',
  'upload': 'Upload',
  'shield-check': 'ShieldCheck',
  'alert-triangle': 'TriangleAlert',
  'triangle-alert': 'TriangleAlert',
  'info': 'Info',
  'check-circle': 'CircleCheck',
  'circle-check': 'CircleCheck',
  'x-circle': 'CircleX',
  'circle-x': 'CircleX',
  'alert-circle': 'CircleAlert',
  'circle-alert': 'CircleAlert',
  'refresh-cw': 'RefreshCw',
  'filter': 'Filter',
  'sliders-horizontal': 'SlidersHorizontal',
  'grid-2x2': 'Grid2x2',
  'list': 'List',
  'image': 'Image',
  'images': 'Images',
  'wallet': 'Wallet',
  'banknote': 'Banknote',
  'message-circle': 'MessageCircle',
  'send': 'Send',
  'edit': 'Pencil',
  'pencil': 'Pencil',
  'eye': 'Eye',
  'download': 'Download',
  'lock': 'Lock',
  'key-round': 'KeyRound',
  'activity': 'Activity',
  'trending-up': 'TrendingUp',
  'trending-down': 'TrendingDown',
  'percent': 'Percent',
  'calendar': 'Calendar',
  'syringe': 'Syringe',
  'thermometer': 'Thermometer',
  'clipboard-list': 'ClipboardList',
  'clipboard-check': 'ClipboardCheck',
  'prescription': 'ClipboardList',
  'save': 'Save',
  'undo-2': 'Undo2',
  'external-link': 'ExternalLink',
  'loader': 'Loader',
  'circle-question-mark': 'CircleQuestionMark',
  'circle-help': 'CircleQuestionMark',
  'shield': 'Shield',
  'circle-user': 'CircleUser',
};

/**
 * Server-side Lucide icon renderer — the icon library is loaded once in Node
 * and inlined as SVG, so no icon font or extra client JS is needed.
 */
export function icon(name: string, className = 'h-4 w-4'): string {
  const key = `${name}|${className}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const resolved = ALIASES[name] ?? name;
  const pascal = resolved
    .split(/[-_]/)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join('');

  const node = (icons as unknown as Record<string, LucideIcon>)[resolved] ??
    (icons as unknown as Record<string, LucideIcon>)[pascal];

  if (!node) {
    const fallback = `<svg xmlns="http://www.w3.org/2000/svg" class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/></svg>`;
    cache.set(key, fallback);
    return fallback;
  }

  const [, attrs, children] = node;
  const inner = children
    .map(([tag, a]) =>
      `<${tag} ${Object.entries(a)
        .map(([k, v]) => `${k}="${String(v).replace(/"/g, '&quot;')}"`)
        .join(' ')} />`,
    )
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${attrs['stroke-width'] ?? 2}" stroke-linecap="round" stroke-linejoin="round" class="${className}" aria-hidden="true">${inner}</svg>`;
  cache.set(name + '|' + className, svg);
  cache.set(key, svg);
  return svg;
}

export { toKebab };
