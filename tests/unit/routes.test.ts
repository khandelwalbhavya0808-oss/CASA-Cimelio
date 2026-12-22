import { describe, expect, it } from 'vitest';
import { pathToRoute, routeToPath } from '../../shared/routes';

describe('real URLs', () => {
  it('maps every static page both ways', () => {
    for (const path of ['/', '/collection', '/cloth', '/consultation', '/commissions', '/admin', '/terms', '/shipping']) {
      const parsed = pathToRoute(path);
      expect(parsed).not.toBeNull();
      expect(routeToPath({ route: parsed!.route })).toBe(path);
    }
  });

  it('parses pieces, bolts, categories and commission references', () => {
    expect(pathToRoute('/piece/camel-tailored-overcoat')).toMatchObject({ route: 'collection', productSlug: 'camel-tailored-overcoat' });
    expect(pathToRoute('/cloth/flax-linen')).toMatchObject({ route: 'fabrics', fabricSlug: 'flax-linen' });
    expect(pathToRoute('/collection/shirts')).toMatchObject({ route: 'collection', category: 'shirts' });
    expect(pathToRoute('/commissions/cc-7k3m9p')).toMatchObject({ route: 'commissions', orderRef: 'CC-7K3M9P' });
    expect(routeToPath({ route: 'collection', productSlug: 'x-y' })).toBe('/piece/x-y');
    expect(routeToPath({ route: 'commissions', orderRef: 'CC-7K3M9P' })).toBe('/commissions/CC-7K3M9P');
  });

  it('treats a trailing slash as the same page and rejects unknown or malformed paths', () => {
    expect(pathToRoute('/collection/')).toMatchObject({ route: 'collection' });
    for (const bad of ['/nope', '/piece/', '/piece/Bad_Slug', '/collection/hats', '/commissions/CC-123', '/piece/a/b', '/piece/<script>']) {
      expect(pathToRoute(bad)).toBeNull();
    }
  });
});
