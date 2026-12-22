import type { RouteId } from '../data/catalog';

interface FooterProps {
  onNavigate: (route: RouteId) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="w-full border-t border-outline-variant bg-surface px-4 lg:px-12 py-10 lg:py-14">
      <div className="max-w-[1440px] mx-auto grid grid-cols-1 md:grid-cols-12 gap-8 pb-10 border-b border-outline-variant">
        <div className="md:col-span-4 flex flex-col gap-3">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="text-left font-display italic text-[28px] leading-[34px] font-medium text-on-surface hover:text-secondary transition-colors cursor-pointer w-fit"
          >
            Casa Cimelio
          </button>
          <p className="font-body text-[14px] leading-[22px] text-on-surface-variant max-w-xs">
            Distinctive menswear, made to order. Cut for a single patron in our Indian atelier.
          </p>
        </div>

        <div className="md:col-span-2 flex flex-col gap-2">
          <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary pb-1">
            Explore
          </span>
          <button
            type="button"
            onClick={() => onNavigate('collection')}
            className="text-left font-body text-[14px] leading-[22px] text-on-surface hover:text-secondary transition-colors cursor-pointer"
          >
            The Collection
          </button>
          <button
            type="button"
            onClick={() => onNavigate('fabrics')}
            className="text-left font-body text-[14px] leading-[22px] text-on-surface hover:text-secondary transition-colors cursor-pointer"
          >
            Fabric &amp; Colour Studio
          </button>
          <button
            type="button"
            onClick={() => onNavigate('consultation')}
            className="text-left font-body text-[14px] leading-[22px] text-on-surface hover:text-secondary transition-colors cursor-pointer"
          >
            Design Consultation
          </button>
          <button
            type="button"
            onClick={() => onNavigate('releases')}
            className="text-left font-body text-[14px] leading-[22px] text-on-surface hover:text-secondary transition-colors cursor-pointer"
          >
            New Releases
          </button>
        </div>

        <div className="md:col-span-3 flex flex-col gap-2">
          <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary pb-1">
            The House
          </span>
          <button
            type="button"
            onClick={() => onNavigate('philosophy')}
            className="text-left font-body text-[14px] leading-[22px] text-on-surface hover:text-secondary transition-colors cursor-pointer"
          >
            Our Philosophy
          </button>
          <button
            type="button"
            onClick={() => onNavigate('craftsmanship')}
            className="text-left font-body text-[14px] leading-[22px] text-on-surface hover:text-secondary transition-colors cursor-pointer"
          >
            The Details
          </button>
          <button
            type="button"
            onClick={() => onNavigate('journal')}
            className="text-left font-body text-[14px] leading-[22px] text-on-surface hover:text-secondary transition-colors cursor-pointer"
          >
            Journal
          </button>
        </div>

        <div className="md:col-span-3 flex flex-col gap-2">
          <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary pb-1">
            Client Services
          </span>
          <button
            type="button"
            onClick={() => onNavigate('size-guide')}
            className="text-left font-body text-[14px] leading-[22px] text-on-surface hover:text-secondary transition-colors cursor-pointer"
          >
            Size Guide
          </button>
          <button
            type="button"
            onClick={() => onNavigate('client-services')}
            className="text-left font-body text-[14px] leading-[22px] text-on-surface hover:text-secondary transition-colors cursor-pointer"
          >
            Client Services
          </button>
          <button
            type="button"
            onClick={() => onNavigate('contact')}
            className="text-left font-body text-[14px] leading-[22px] text-on-surface hover:text-secondary transition-colors cursor-pointer"
          >
            Contact
          </button>
          <button
            type="button"
            onClick={() => onNavigate('commissions')}
            className="text-left font-body text-[14px] leading-[22px] text-on-surface hover:text-secondary transition-colors cursor-pointer"
          >
            Your Commissions
          </button>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="text-left font-body text-[14px] leading-[22px] text-on-surface-variant hover:text-secondary transition-colors cursor-pointer"
          >
            Catalog Admin
          </button>
        </div>
      </div>

      <div className="max-w-[1440px] mx-auto pt-6 flex flex-wrap items-center justify-between gap-4 text-on-surface-variant">
        <span className="font-body text-[14px] leading-[22px]">© 2026 Casa Cimelio.</span>
        <div className="flex flex-wrap items-center gap-6">
          <button
            type="button"
            onClick={() => onNavigate('terms')}
            className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] hover:text-on-surface transition-colors cursor-pointer"
          >
            Terms &amp; Conditions
          </button>
          <button
            type="button"
            onClick={() => onNavigate('privacy')}
            className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] hover:text-on-surface transition-colors cursor-pointer"
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => onNavigate('shipping')}
            className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] hover:text-on-surface transition-colors cursor-pointer"
          >
            Shipping, Cancellation &amp; Refunds
          </button>
        </div>
      </div>
    </footer>
  );
}
