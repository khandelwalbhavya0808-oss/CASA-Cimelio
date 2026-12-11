import type { CategoryId, Product, RouteId } from '../data/catalog';
import { HeroShowcase } from './HeroShowcase';
import type { IntroPhase } from './LoadingCurtain';

interface HomeViewProps {
  products: Product[];
  bgOverrides: Record<string, string>;
  customCutouts: Record<string, string>;
  introPhase?: IntroPhase;
  onNavigate?: (route: RouteId, category?: CategoryId) => void;
  onReplayIntro: () => void;
  onSelectProduct: (product: Product) => void;
}

export function HomeView({
  products,
  bgOverrides,
  customCutouts,
  introPhase = 'done',
  onReplayIntro,
  onSelectProduct,
}: HomeViewProps) {
  return (
    <div className="w-full">
      {/* FULL-BLEED KINETIC HERO SHOWCASE */}
      <HeroShowcase
        products={products}
        bgOverrides={bgOverrides}
        customCutouts={customCutouts}
        introPhase={introPhase}
        onSelectProduct={onSelectProduct}
        onReplayIntro={onReplayIntro}
      />
    </div>
  );
}
