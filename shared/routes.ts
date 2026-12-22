/**
 * Real URLs for the existing in-app routes (RouteId). Shared by the Worker (status codes,
 * share previews) and the storefront (history sync), so both agree on every path.
 */
import type { CategoryId, RouteId } from '../src/data/catalog';

export interface ParsedRoute {
  route: RouteId;
  productSlug?: string;
  fabricSlug?: string;
  category?: CategoryId;
  orderRef?: string;
  title?: string;
}

const STATIC: Record<string, { route: RouteId; title?: string }> = {
  '/': { route: 'home' },
  '/collection': { route: 'collection', title: 'The Collection' },
  '/cloth': { route: 'fabrics', title: 'The Cloth Library' },
  '/philosophy': { route: 'philosophy', title: 'Our Philosophy' },
  '/consultation': { route: 'consultation', title: 'Design Consultation' },
  '/commissions': { route: 'commissions', title: 'Your Commissions' },
  '/admin': { route: 'admin', title: 'Atelier Admin' },
  '/client-services': { route: 'client-services', title: 'Client Services' },
  '/contact': { route: 'contact', title: 'Contact' },
  '/releases': { route: 'releases', title: 'Releases' },
  '/craftsmanship': { route: 'craftsmanship', title: 'Craftsmanship' },
  '/journal': { route: 'journal', title: 'Journal' },
  '/terms': { route: 'terms', title: 'Terms & Conditions' },
  '/privacy': { route: 'privacy', title: 'Privacy' },
  '/shipping': { route: 'shipping', title: 'Shipping, Cancellation & Refunds' },
};

const ROUTE_PATH: Partial<Record<RouteId, string>> = Object.fromEntries(
  Object.entries(STATIC).map(([path, v]) => [v.route, path])
);

const CATEGORY_IDS = new Set(['overcoats', 'turtlenecks', 'polos', 'sweaters', 'shirts', 'trousers']);
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const REF = /^CC-[0-9A-HJKMNP-TV-Z]{6}$/i;

export function pathToRoute(rawPath: string): ParsedRoute | null {
  const path = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath;
  const hit = STATIC[path];
  if (hit) return { ...hit };

  const [, first, second, ...rest] = path.split('/');
  if (rest.length > 0 || !second) return null;
  const value = decodeURIComponent(second);
  if (first === 'piece' && SLUG.test(value)) return { route: 'collection', productSlug: value };
  if (first === 'cloth' && SLUG.test(value)) return { route: 'fabrics', fabricSlug: value, title: 'The Cloth Library' };
  if (first === 'collection' && CATEGORY_IDS.has(value)) {
    return { route: 'collection', category: value as CategoryId, title: 'The Collection' };
  }
  if (first === 'commissions' && REF.test(value)) {
    return { route: 'commissions', orderRef: value.toUpperCase(), title: 'Your Commissions' };
  }
  return null;
}

export function routeToPath(state: {
  route: RouteId;
  productSlug?: string | null;
  fabricSlug?: string | null;
  orderRef?: string | null;
}): string {
  if (state.productSlug) return `/piece/${encodeURIComponent(state.productSlug)}`;
  if (state.route === 'fabrics' && state.fabricSlug) return `/cloth/${encodeURIComponent(state.fabricSlug)}`;
  if (state.route === 'commissions' && state.orderRef) return `/commissions/${encodeURIComponent(state.orderRef)}`;
  return ROUTE_PATH[state.route] ?? '/';
}
