import { useState } from 'react';
import { Heart, Menu, Search, ShoppingBag, Volume2, VolumeX, X } from 'lucide-react';
import type { RouteId } from '../data/catalog';
import { useAtelierSound } from '../utils/atelierAudio';
import { CasaCimelioWordmark } from './CasaCimelioBrandMark';
import type { IntroPhase } from './LoadingCurtain';

interface NavbarProps {
  currentRoute: RouteId;
  onNavigate: (route: RouteId) => void;
  onOpenSearch: () => void;
  onOpenWishlist: () => void;
  onOpenBag: () => void;
  wishlistCount: number;
  bagCount: number;
  introPhase?: IntroPhase;
}

const NAV_LINKS: { route: RouteId; label: string }[] = [
  { route: 'collection', label: 'The Collection' },
  { route: 'fabrics', label: 'Fabric & Colour Studio' },
  { route: 'philosophy', label: 'Our Philosophy' },
  { route: 'consultation', label: 'Design Consultation' },
];

export function Navbar({
  currentRoute,
  onNavigate,
  onOpenSearch,
  onOpenWishlist,
  onOpenBag,
  wishlistCount,
  bagCount,
  introPhase = 'done',
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { soundEnabled, toggleSound } = useAtelierSound();

  const handleNavClick = (route: RouteId) => {
    setMobileMenuOpen(false);
    onNavigate(route);
  };

  const isHeaderHidden = introPhase === 'active';
  const hideWordmarkDuringGlide = introPhase !== 'done';

  return (
    <>
      <header
        className={`fixed top-4 lg:top-6 inset-x-0 z-40 w-full px-4 lg:px-12 flex items-center justify-between gap-4 pointer-events-none transition-opacity duration-[380ms] ease-out will-change-[opacity] ${
          isHeaderHidden ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {/* Zone 1: Brand Wordmark Pill */}
        <button
          type="button"
          onClick={() => handleNavClick('home')}
          aria-label="Casa Cimelio — Home"
          className={`${
            isHeaderHidden ? 'pointer-events-none' : 'pointer-events-auto'
          } inline-flex items-center rounded-full bg-surface-container-low/92 backdrop-blur-md border border-outline-variant px-4 lg:px-5 py-2 lg:py-2.5 text-on-surface transition-colors duration-[180ms] hover:border-primary whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary`}
        >
          <span
            id="cc-header-wordmark"
            className={`inline-flex items-center w-[108px] lg:w-[122px] ${
              hideWordmarkDuringGlide ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <CasaCimelioWordmark
              initialSolid
              inkColor="currentColor"
              className="w-full h-auto block"
            />
          </span>
          <span className="sr-only">Casa Cimelio</span>
        </button>

        {/* Zone 2: Desktop Navigation Links Pill */}
        <nav
          aria-label="Primary Navigation"
          className={`${
            isHeaderHidden ? 'pointer-events-none' : 'pointer-events-auto'
          } hidden lg:flex items-center gap-6 rounded-full bg-surface-container-low/92 backdrop-blur-md border border-outline-variant px-7 py-2.5`}
        >
          {NAV_LINKS.map((item) => {
            const active = currentRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNavClick(item.route)}
                aria-current={active ? 'page' : undefined}
                className={`font-label text-[11px] font-semibold uppercase tracking-[1.2px] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary rounded-sm ${
                  active
                    ? 'text-on-surface underline decoration-tertiary underline-offset-4'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Utility Action Pill */}
        <div
          className={`${
            isHeaderHidden ? 'pointer-events-none' : 'pointer-events-auto'
          } flex items-center gap-1 lg:gap-1.5 rounded-full bg-surface-container-low/92 backdrop-blur-md border border-outline-variant px-2 lg:px-3 py-1 lg:py-1.5 shrink-0`}
        >
          <button
            type="button"
            onClick={toggleSound}
            aria-label={soundEnabled ? 'Mute atelier sound cues' : 'Enable atelier sound cues'}
            aria-pressed={soundEnabled}
            title={soundEnabled ? 'Sound on — click to mute' : 'Sound muted — click to enable'}
            className={`inline-flex items-center justify-center w-9 h-9 lg:w-8 lg:h-8 rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary ${
              soundEnabled
                ? 'text-on-surface hover:bg-surface-container'
                : 'text-on-surface-variant/65 hover:text-on-surface hover:bg-surface-container'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-[16px] h-[16px]" strokeWidth={1.6} aria-hidden="true" />
            ) : (
              <VolumeX className="w-[16px] h-[16px]" strokeWidth={1.6} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search collection and fabrics"
            className="inline-flex items-center justify-center w-9 h-9 lg:w-8 lg:h-8 rounded-full text-on-surface hover:bg-surface-container transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary"
          >
            <Search className="w-[17px] h-[17px]" strokeWidth={1.6} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onOpenWishlist}
            aria-label={`Wishlist (${wishlistCount} saved)`}
            className="relative inline-flex items-center justify-center w-9 h-9 lg:w-8 lg:h-8 rounded-full text-on-surface hover:bg-surface-container transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary"
          >
            <Heart
              className="w-[17px] h-[17px]"
              strokeWidth={1.6}
              fill={wishlistCount > 0 ? '#673A1E' : 'none'}
              color={wishlistCount > 0 ? '#673A1E' : 'currentColor'}
              aria-hidden="true"
            />
            {wishlistCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-secondary text-on-secondary text-[10px] font-semibold tabular-nums flex items-center justify-center">
                {wishlistCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenBag}
            aria-label={`Bespoke bag and patron account (${bagCount} items)`}
            className="relative inline-flex items-center justify-center w-9 h-9 lg:w-8 lg:h-8 rounded-full text-on-surface hover:bg-surface-container transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary"
          >
            <ShoppingBag className="w-[17px] h-[17px]" strokeWidth={1.6} aria-hidden="true" />
            {bagCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-primary text-on-primary text-[10px] font-semibold tabular-nums flex items-center justify-center">
                {bagCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-full text-on-surface hover:bg-surface-container transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary"
          >
            {mobileMenuOpen ? (
              <X className="w-[18px] h-[18px]" strokeWidth={1.6} aria-hidden="true" />
            ) : (
              <Menu className="w-[18px] h-[18px]" strokeWidth={1.6} aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-primary/25 backdrop-blur-xs flex justify-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-72 max-w-[85vw] h-full bg-surface border-l border-outline-variant p-6 flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col gap-6">
              <div className="flex items-center justify-between border-b border-outline-variant pb-4">
                <span className="font-display italic text-[22px] font-semibold text-on-surface">
                  Casa Cimelio
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close menu"
                  className="inline-flex items-center justify-center w-10 h-10 rounded-full border border-outline-variant text-on-surface"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex flex-col gap-3" aria-label="Mobile Navigation">
                <button
                  type="button"
                  onClick={() => handleNavClick('home')}
                  className={`text-left py-2.5 px-3 rounded-md font-label text-[12px] font-semibold uppercase tracking-[1.2px] ${
                    currentRoute === 'home'
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface hover:bg-surface-container'
                  }`}
                >
                  Atelier Intro
                </button>
                {NAV_LINKS.map((item) => (
                  <button
                    key={item.route}
                    type="button"
                    onClick={() => handleNavClick(item.route)}
                    className={`text-left py-2.5 px-3 rounded-md font-label text-[12px] font-semibold uppercase tracking-[1.2px] ${
                      currentRoute === item.route
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface hover:bg-surface-container'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </nav>
            </div>
            <div className="border-t border-outline-variant pt-4 flex flex-col gap-2 text-on-surface-variant">
              <button
                type="button"
                onClick={() => handleNavClick('size-guide')}
                className="text-left font-body text-[14px] hover:text-on-surface"
              >
                Size Guide
              </button>
              <button
                type="button"
                onClick={() => handleNavClick('client-services')}
                className="text-left font-body text-[14px] hover:text-on-surface"
              >
                Client Services
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
