import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { pathToRoute, routeToPath } from '../shared/routes';
import { priceLine, rupeesToPaise } from '../shared/pricing';
import { CollectionView } from './components/CollectionView';
import { CommissionsView } from './components/CommissionsView';
import { ConsultationView, InfoPageView, PhilosophyView } from './components/EditorialViews';
import { FabricsView } from './components/FabricsView';
import { Footer } from './components/Footer';
import { HomeView } from './components/HomeView';
import {
  hasSeenIntroInSession,
  LoadingCurtain,
  markIntroSeenInSession,
  type IntroPhase,
} from './components/LoadingCurtain';
import { Navbar } from './components/Navbar';
import { BagDrawer, SearchOverlay, WishlistDrawer, type BagItem } from './components/Overlays';
import { ProductPage } from './components/ProductPage';
import { SizeGuideModal } from './components/SizeGuideModal';
import { type CategoryId, type FabricBolt, type Product, type RouteId } from './data/catalog';
import { api } from './lib/api';
import { useCatalog } from './lib/catalog';
import { usePatronState } from './lib/patronState';
import { useSession } from './lib/session';
import type { MonogramSpec } from './utils/monogram';
import { buildStagePalette } from './utils/stagePalette';

// The admin is its own bundle: patrons never download it.
const AdminApp = lazy(() => import('./admin/AdminApp'));

// Background colours now come from the database (products.background_color_override).
const NO_BG_OVERRIDES: Record<string, string> = {};

interface InitialLocation {
  route: RouteId;
  category?: CategoryId;
  productSlug?: string;
  fabricSlug?: string;
  orderRef?: string;
}

function readLocation(): InitialLocation {
  const parsed = typeof window !== 'undefined' ? pathToRoute(window.location.pathname) : null;
  return parsed ?? { route: 'home' };
}

export default function App() {
  const catalog = useCatalog();
  const { publishedProducts, customCutouts, productById, fabricById, fabrics, settings } = catalog;
  const session = useSession();
  const initialLocation = useMemo(readLocation, []);

  const [showLoader, setShowLoader] = useState<boolean>(() => !hasSeenIntroInSession());
  const [loaderPlayKey, setLoaderPlayKey] = useState(0);
  const [introPhase, setIntroPhase] = useState<IntroPhase>(() =>
    showLoader ? 'active' : 'done'
  );

  const [route, setRoute] = useState<RouteId>(initialLocation.route);
  const [collectionFilter, setCollectionFilter] = useState<CategoryId>(
    initialLocation.category ?? 'all'
  );
  const [preselectedFabricId, setPreselectedFabricId] = useState<string | null>(
    () => fabrics.find((f) => f.slug === initialLocation.fabricSlug)?.id ?? null
  );
  const [commissionRef, setCommissionRef] = useState<string | null>(
    initialLocation.orderRef ?? null
  );

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(() =>
    initialLocation.productSlug
      ? catalog.products.find((p) => p.slug === initialLocation.productSlug) ?? null
      : null
  );

  // The collection stays mounted (hidden) behind a piece opened from it, so going back
  // returns to the same filter, sort order and scroll position.
  const [collectionSeen, setCollectionSeen] = useState(false);
  const [collectionVisit, setCollectionVisit] = useState(0); // bumped by breadcrumbs to apply their category
  if (route === 'collection' && !selectedProduct && !collectionSeen) setCollectionSeen(true);
  if (route !== 'collection' && collectionSeen) setCollectionSeen(false);

  // "Discuss a custom design" carries the patron's selection into the consultation notes.
  const [consultationNotes, setConsultationNotes] = useState('');

  const [searchOpen, setSearchOpen] = useState(false);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [sizeGuideState, setSizeGuideState] = useState<{
    open: boolean;
    category?: CategoryId;
    onApply?: (size: string) => void;
  }>({ open: false });
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const patronState = usePatronState({
    patron: session.patron,
    ready: session.ready,
    catalog,
    onSyncError: setToastMessage,
  });
  const { wishlistIds } = patronState;

  // Bag lines hydrated against the live catalogue; prices always reflect current admin prices
  // (display only — the server re-prices at checkout).
  const bagItems = useMemo<BagItem[]>(() => {
    const out: BagItem[] = [];
    for (const line of patronState.bagLines) {
      const product = productById.get(line.productId);
      if (!product) continue;
      // Bags saved before pieces had a cloth choice fall back to the piece's own cloth.
      const fabric = fabricById.get(line.fabricId ?? product.fabricId);
      if (!fabric) continue;
      const priced = priceLine({
        basePaise: product.pricePaise ?? rupeesToPaise(product.price),
        surchargePaise: fabric.surchargePaise ?? rupeesToPaise(fabric.surcharge),
        hasMonogram: Boolean(line.monogram && line.monogram.initials.trim()),
        monogramPaise: settings.monogram_price_paise,
        quantity: Math.min(Math.max(line.quantity, 1), 20),
      });
      out.push({
        key: line.key,
        product,
        fabric,
        colour: line.colour,
        size: line.size,
        customNotes: line.notes || undefined,
        monogram: line.monogram ?? undefined,
        unitPrice: priced ? priced.unitPricePaise / 100 : null,
        quantity: line.quantity,
      });
    }
    return out;
  }, [patronState.bagLines, productById, fabricById, settings.monogram_price_paise]);

  // Compute the exact radial background palette of the first garment in the homepage carousel
  // so the intro's 3.8-4.6s circular colour spread blends seamlessly into the live homepage stage
  const firstHeroPalette = useMemo(() => {
    const first = publishedProducts[0] ?? catalog.products[0];
    if (!first) return buildStagePalette('#442E21', '', undefined, undefined);
    return buildStagePalette(
      first.garmentColorHex,
      first.backdropLabel,
      first.backgroundColorOverride,
      first.preferLightStage
    );
  }, [publishedProducts, catalog.products]);

  // ---- Real URLs (approved addition D): state -> address bar, back/forward -> state.
  const fromHistory = useRef(false);
  const collectionScroll = useRef(0);
  const currentPath = routeToPath({
    route,
    productSlug: selectedProduct?.slug ?? null,
    fabricSlug:
      route === 'fabrics' && preselectedFabricId
        ? fabricById.get(preselectedFabricId)?.slug ?? null
        : null,
    orderRef: route === 'commissions' ? commissionRef : null,
  });

  useEffect(() => {
    if (fromHistory.current) {
      fromHistory.current = false;
      // Back from a piece: runs after the browser's own restore, which acted on the piece page.
      if (collectionSeen && !selectedProduct) {
        const top = collectionScroll.current;
        requestAnimationFrame(() => window.scrollTo({ top, behavior: 'instant' as ScrollBehavior }));
      }
      return;
    }
    if (window.location.pathname !== currentPath) {
      window.history.pushState(null, '', currentPath);
    }
  }, [currentPath]);

  useEffect(() => {
    const onPop = () => {
      const loc = readLocation();
      fromHistory.current = true;
      setRoute(loc.route);
      if (loc.category) setCollectionFilter(loc.category);
      setSelectedProduct(
        loc.productSlug ? catalog.products.find((p) => p.slug === loc.productSlug) ?? null : null
      );
      setPreselectedFabricId(
        loc.fabricSlug ? fabrics.find((f) => f.slug === loc.fabricSlug)?.id ?? null : null
      );
      setCommissionRef(loc.orderRef ?? null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [catalog.products, fabrics]);

  useEffect(() => {
    if (!toastMessage) return;
    const id = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(id);
  }, [toastMessage]);

  const handleFinishLoader = useCallback(() => {
    setShowLoader(false);
    setIntroPhase('done');
    markIntroSeenInSession();
  }, []);

  const handleReplayIntro = () => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    setIntroPhase('active');
    setLoaderPlayKey((k) => k + 1);
    setShowLoader(true);
  };

  const handleNavigate = (nextRoute: RouteId, category?: CategoryId) => {
    if (nextRoute === 'size-guide') {
      setSizeGuideState({ open: true, category });
      return;
    }
    setSelectedProduct(null);
    if (nextRoute !== 'consultation') setConsultationNotes('');
    if (category) setCollectionFilter(category);
    if (nextRoute !== 'fabrics') setPreselectedFabricId(null);
    if (nextRoute !== 'commissions') setCommissionRef(null);
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenProduct = (next: Product) => {
    if (route === 'collection' && !selectedProduct) collectionScroll.current = window.scrollY;
    setSelectedProduct(next);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleOpenFabric = (fabricId: string | null) => {
    setSelectedProduct(null);
    setPreselectedFabricId(fabricId);
    setRoute('fabrics');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleWishlist = (id: string) => {
    const saved = patronState.toggleWishlist(id);
    setToastMessage(saved ? 'Saved to wishlist' : 'Removed from wishlist');
  };

  const handleViewCommission = (reference: string | null) => {
    setBagOpen(false);
    setSelectedProduct(null);
    setCommissionRef(reference);
    setRoute('commissions');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleJoinWaitlist = async (productId: string, email: string) => {
    await api('/waitlist', { body: { productId, email } });
  };

  const handleAddToBag = (payload: {
    product: Product;
    fabric?: FabricBolt;
    colour: string;
    size: string;
    customMeasurements?: string;
    customNotes?: string;
    monogram?: MonogramSpec;
    unitPrice?: number | null;
  }) => {
    const notes = payload.customNotes || payload.customMeasurements || '';
    const monoSig = payload.monogram?.initials
      ? `${payload.monogram.initials}-${payload.monogram.placement}-${payload.monogram.style}-${payload.monogram.thread}`
      : 'none';
    const key = `${payload.product.id}__${payload.fabric?.id || 'default'}__${payload.colour}__${payload.size}__${notes}__${monoSig}`;

    patronState.addToBag({
      key,
      productId: payload.product.id,
      fabricId: payload.fabric?.id ?? null,
      colour: payload.colour,
      size: payload.size,
      notes,
      monogram: payload.monogram ?? null,
    });
    setToastMessage(`Added ${payload.product.name} to bespoke bag`);
    setBagOpen(true);
  };

  const totalBagCount = bagItems.reduce((sum, i) => sum + i.quantity, 0);

  return (
    <>
      <LoadingCurtain
        visible={showLoader}
        playKey={loaderPlayKey}
        targetPalette={firstHeroPalette}
        onPhaseChange={setIntroPhase}
        onFinish={handleFinishLoader}
      />

      <div className="min-h-screen flex flex-col justify-between bg-surface text-on-surface">
        <Navbar
          currentRoute={selectedProduct ? 'collection' : route}
          onNavigate={(r) => handleNavigate(r)}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenWishlist={() => setWishlistOpen(true)}
          onOpenBag={() => setBagOpen(true)}
          wishlistCount={wishlistIds.length}
          bagCount={totalBagCount}
          introPhase={introPhase}
        />

        <main className={`flex-1 w-full ${route === 'home' && !selectedProduct ? '' : 'pt-20 lg:pt-24'}`}>
          {selectedProduct && (
            <ProductPage
              key={selectedProduct.id}
              product={productById.get(selectedProduct.id) ?? selectedProduct}
              products={publishedProducts}
              fabrics={fabrics}
              settings={settings}
              customCutouts={customCutouts}
              isWishlisted={wishlistIds.includes(selectedProduct.id)}
              onToggleWishlist={handleToggleWishlist}
              onAddToBag={handleAddToBag}
              onJoinWaitlist={handleJoinWaitlist}
              onOpenSizeGuide={(cat, onApply) =>
                setSizeGuideState({ open: true, category: cat, onApply })
              }
              onOpenCollection={(cat) => {
                setCollectionVisit((n) => n + 1);
                handleNavigate('collection', cat);
              }}
              onOpenFabrics={handleOpenFabric}
              onOpenShipping={() => handleNavigate('shipping')}
              onDiscussDesign={(notes) => {
                handleNavigate('consultation');
                setConsultationNotes(notes);
              }}
              onSelectProduct={handleOpenProduct}
            />
          )}

          {route === 'home' && !selectedProduct && (
            <HomeView
              products={publishedProducts}
              bgOverrides={NO_BG_OVERRIDES}
              customCutouts={customCutouts}
              introPhase={introPhase}
              onNavigate={handleNavigate}
              onReplayIntro={handleReplayIntro}
              onSelectProduct={handleOpenProduct}
            />
          )}

          {route === 'collection' && (!selectedProduct || collectionSeen) && (
            <div hidden={Boolean(selectedProduct)}>
              <CollectionView
                key={collectionVisit}
                products={publishedProducts}
                customCutouts={customCutouts}
                initialCategory={collectionFilter}
                wishlistIds={wishlistIds}
                onToggleWishlist={handleToggleWishlist}
                onSelectProduct={handleOpenProduct}
              />
            </div>
          )}

          {route === 'fabrics' && !selectedProduct && (
            <FabricsView
              products={publishedProducts}
              customCutouts={customCutouts}
              preselectedFabricId={preselectedFabricId}
              onNavigateToCategory={(cat) => handleNavigate('collection', cat)}
              onOpenSizeGuide={(cat, onApply) =>
                setSizeGuideState({ open: true, category: cat, onApply })
              }
              onAddCommissionToBag={({
                product,
                fabric,
                colour,
                size,
                customNotes,
                unitPrice,
              }) =>
                handleAddToBag({
                  product,
                  fabric,
                  colour,
                  size,
                  customNotes,
                  unitPrice,
                })
              }
            />
          )}

          {route === 'admin' && !selectedProduct && (
            <Suspense fallback={null}>
              <AdminApp onBackToCarousel={() => handleNavigate('home')} onToast={setToastMessage} />
            </Suspense>
          )}

          {route === 'philosophy' && !selectedProduct && <PhilosophyView onNavigate={(r) => handleNavigate(r)} />}

          {route === 'consultation' && !selectedProduct && (
            <ConsultationView key={consultationNotes} initialNotes={consultationNotes} />
          )}

          {route === 'commissions' && !selectedProduct && (
            <CommissionsView
              key={commissionRef ?? 'all'}
              focusReference={commissionRef}
              onSelectReference={(ref) => setCommissionRef(ref)}
              onNavigate={(r) => handleNavigate(r)}
            />
          )}

          {!selectedProduct &&
            route !== 'home' &&
            route !== 'collection' &&
            route !== 'fabrics' &&
            route !== 'admin' &&
            route !== 'philosophy' &&
            route !== 'consultation' &&
            route !== 'commissions' && (
              <InfoPageView route={route} onNavigate={(r) => handleNavigate(r)} />
            )}
        </main>

        {(route !== 'home' || selectedProduct) && <Footer onNavigate={(r) => handleNavigate(r)} />}
      </div>

      {/* Interactive Overlays */}
      <SearchOverlay
        open={searchOpen}
        products={publishedProducts}
        customCutouts={customCutouts}
        onClose={() => setSearchOpen(false)}
        onSelectProduct={handleOpenProduct}
        onSelectFabric={handleOpenFabric}
      />

      <WishlistDrawer
        open={wishlistOpen}
        wishlistIds={wishlistIds}
        customCutouts={customCutouts}
        onClose={() => setWishlistOpen(false)}
        onToggleWishlist={handleToggleWishlist}
        onSelectProduct={handleOpenProduct}
      />

      <BagDrawer
        open={bagOpen}
        items={bagItems}
        customCutouts={customCutouts}
        onClose={() => setBagOpen(false)}
        onUpdateQty={patronState.updateQuantity}
        onUpdateItemMonogram={patronState.setMonogram}
        onRemoveItem={patronState.removeFromBag}
        onOrderPlaced={patronState.removeOrderedLines}
        onViewCommission={handleViewCommission}
        onBookConsultation={() => {
          setBagOpen(false);
          handleNavigate('consultation');
        }}
      />

      <SizeGuideModal
        open={sizeGuideState.open}
        initialCategory={sizeGuideState.category}
        canApplySize={Boolean(sizeGuideState.onApply)}
        onApplySize={(size) => {
          sizeGuideState.onApply?.(size);
          setToastMessage(`Selected size ${size}`);
        }}
        onBookConsultation={() => handleNavigate('consultation')}
        onClose={() => setSizeGuideState({ open: false })}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-5 py-2.5 shadow-md font-label text-[11px] font-semibold uppercase tracking-[1px]"
        >
          <Check className="w-3.5 h-3.5 text-tertiary" />
          <span>{toastMessage}</span>
        </div>
      )}
    </>
  );
}
