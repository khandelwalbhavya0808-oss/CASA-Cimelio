/**
 * Serves the SPA shell with the live catalogue inlined (first paint has real data, zero
 * extra requests) and per-page titles / share previews for real URLs.
 */
import { pathToRoute } from '../shared/routes';
import type { CatalogPayload } from '../shared/catalog';

const DEFAULT_TITLE = 'Casa Cimelio — Made-to-Order Menswear Atelier';

export const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(self "https://api.razorpay.com")',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

/**
 * Content-Security-Policy for the HTML shell. No inline script is allowed: the shell's only
 * inline blocks are JSON data (type="application/json"), which CSP does not execute. The
 * origins are exactly what the site loads: Google Fonts, Supabase (auth, data, uploaded
 * images) and Razorpay Checkout. Inline styles stay allowed (animation and Razorpay's modal
 * set them); they cannot run script.
 */
export function contentSecurityPolicy(supabaseUrl: string): string {
  const supabase = new URL(supabaseUrl).origin;
  return [
    "default-src 'self'",
    "script-src 'self' https://checkout.razorpay.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    `img-src 'self' data: blob: ${supabase} https://*.razorpay.com`,
    `connect-src 'self' ${supabase} https://*.razorpay.com`,
    'frame-src https://api.razorpay.com https://checkout.razorpay.com',
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; ');
}

/** JSON safe to embed inside <script type="application/json">. */
export function safeJsonForHtml(json: string): string {
  return json.replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

interface PageMeta {
  title: string;
  description?: string;
  image?: string;
  found: boolean;
}

export function metaForPath(pathname: string, catalog: CatalogPayload | null, siteUrl: string): PageMeta {
  const route = pathToRoute(pathname);
  if (!route) return { title: DEFAULT_TITLE, found: false };
  if (route.productSlug) {
    const p = catalog?.products.find((x) => x.slug === route.productSlug);
    if (!p) return { title: DEFAULT_TITLE, found: !catalog };
    const img = p.customCutoutUrl ?? p.responsiveImage?.desktopWebp ?? p.image;
    return {
      title: `${p.name} — Casa Cimelio`,
      description: p.description,
      image: img ? new URL(img, siteUrl).toString() : undefined,
      found: true,
    };
  }
  if (route.fabricSlug) {
    const f = catalog?.fabrics.find((x) => x.slug === route.fabricSlug);
    if (!f) return { title: DEFAULT_TITLE, found: !catalog };
    return {
      title: `${f.name} — The Cloth Library · Casa Cimelio`,
      description: f.notes,
      image: new URL(f.swatchImage.desktopWebp, siteUrl).toString(),
      found: true,
    };
  }
  return { title: route.title ? `${route.title} — Casa Cimelio` : DEFAULT_TITLE, found: true };
}

export function renderShell(
  shell: Response,
  catalogJson: string | null,
  meta: PageMeta,
  canonicalUrl: string,
  configJson?: string,
  supabaseUrl?: string
): Response {
  const setContent = (content?: string) => ({
    element(el: Element) {
      if (content) el.setAttribute('content', content);
    },
  });
  const rewriter = new HTMLRewriter()
    .on('title', { element: (el) => void el.setInnerContent(meta.title) })
    .on('meta[property="og:title"]', setContent(meta.title))
    .on('meta[name="description"]', setContent(meta.description))
    .on('meta[property="og:description"]', setContent(meta.description))
    .on('head', {
      element(el) {
        el.append(`<link rel="canonical" href="${canonicalUrl.replace(/"/g, '&quot;')}" />`, { html: true });
        if (meta.image) {
          el.append(`<meta property="og:image" content="${meta.image.replace(/"/g, '&quot;')}" />`, { html: true });
        }
        if (configJson) {
          el.append(`<script id="cc-config" type="application/json">${safeJsonForHtml(configJson)}</script>`, {
            html: true,
          });
        }
        if (catalogJson) {
          el.append(`<script id="cc-catalog" type="application/json">${safeJsonForHtml(catalogJson)}</script>`, {
            html: true,
          });
        }
      },
    });

  const headers = new Headers(shell.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
  if (supabaseUrl) headers.set('Content-Security-Policy', contentSecurityPolicy(supabaseUrl));
  // The shell carries live data: browsers revalidate, the edge never stores it.
  headers.set('Cache-Control', 'no-cache');
  headers.delete('ETag');
  return rewriter.transform(
    new Response(shell.body, { status: meta.found ? 200 : 404, headers })
  );
}
