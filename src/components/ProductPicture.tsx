import type { Product } from '../data/catalog';
import { GarmentArtwork } from './AtelierVisuals';

export type ShadowTone = 'on-light' | 'on-dark' | 'subtle' | 'none';

interface ProductPictureProps {
  product: Product;
  customCutoutUrl?: string;
  eager?: boolean;
  sizes?: string;
  className?: string;
  draggable?: boolean;
  shadowTone?: ShadowTone;
}

const SHADOW_FILTERS: Record<ShadowTone, string | undefined> = {
  'on-light':
    'drop-shadow(0 20px 24px rgba(42, 22, 16, 0.22)) drop-shadow(0 5px 8px rgba(42, 22, 16, 0.14))',
  'on-dark':
    'drop-shadow(0 24px 28px rgba(8, 3, 4, 0.42)) drop-shadow(0 6px 10px rgba(8, 3, 4, 0.24))',
  subtle:
    'drop-shadow(0 8px 12px rgba(42, 22, 16, 0.18)) drop-shadow(0 2px 4px rgba(42, 22, 16, 0.1))',
  none: undefined,
};

/**
 * Renders transparent cutout garment photography (WebP with PNG fallback, 440w mobile & 800w desktop)
 * floating directly on any surface with a natural contour-hugging drop-shadow and zero box backdrop.
 */
export function ProductPicture({
  product,
  customCutoutUrl,
  eager = false,
  sizes = '(max-width: 640px) 220px, (max-width: 1024px) 280px, 340px',
  className = 'w-full h-full object-contain',
  draggable = false,
  shadowTone = 'on-light',
}: ProductPictureProps) {
  const filterStyle = SHADOW_FILTERS[shadowTone]
    ? { filter: SHADOW_FILTERS[shadowTone] }
    : undefined;

  if (customCutoutUrl) {
    return (
      <img
        src={customCutoutUrl}
        alt={product.altText}
        width={800}
        height={1000}
        loading={eager ? 'eager' : 'lazy'}
        decoding={eager ? 'sync' : 'async'}
        referrerPolicy="no-referrer"
        draggable={draggable}
        style={filterStyle}
        className={className}
      />
    );
  }

  if (product.responsiveImage) {
    const { desktopWebp, mobileWebp, desktopPng, mobilePng, width, height } =
      product.responsiveImage;
    return (
      <picture className="block w-full h-full">
        <source
          type="image/webp"
          srcSet={`${mobileWebp} 440w, ${desktopWebp} 800w`}
          sizes={sizes}
        />
        <img
          src={desktopPng}
          srcSet={`${mobilePng} 440w, ${desktopPng} 800w`}
          sizes={sizes}
          alt={product.altText}
          width={width}
          height={height}
          loading={eager ? 'eager' : 'lazy'}
          decoding={eager ? 'sync' : 'async'}
          referrerPolicy="no-referrer"
          draggable={draggable}
          style={filterStyle}
          className={className}
        />
      </picture>
    );
  }

  if (product.image) {
    return (
      <img
        src={product.image}
        alt={product.altText}
        loading={eager ? 'eager' : 'lazy'}
        referrerPolicy="no-referrer"
        draggable={draggable}
        style={filterStyle}
        className={className}
      />
    );
  }

  if (product.artworkVariant) {
    return <GarmentArtwork variant={product.artworkVariant} title={product.name} />;
  }

  return null;
}
