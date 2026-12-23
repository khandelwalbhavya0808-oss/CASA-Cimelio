import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { CatalogAdminView } from './components/CatalogAdminView';
import { CollectionView } from './components/CollectionView';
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
import { ProductDetailModal } from './components/ProductDetailModal';
import { SizeGuideModal } from './components/SizeGuideModal';
import {
  ALL_PRODUCTS,
  type CategoryId,
  type FabricBolt,
  type Product,
  type RouteId,
} from './data/catalog';
import {
  bindAtelierAudioUnlock,
  playBagChime,
  unlockAtelierAudio,
} from './utils/atelierAudio';
import { loadCustomCutouts, saveCustomCutouts } from './utils/garmentCutout';
import type { MonogramSpec } from './utils/monogram';
import {
  buildStagePalette,
  loadBackgroundOverrides,
  loadStatusOverrides,
  saveBackgroundOverrides,
  saveStatusOverrides,
} from './utils/stagePalette';

export default function App() {
  const [showLoader, setShowLoader] = useState<boolean>(() => !hasSeenIntroInSession());
  const [loaderPlayKey, setLoaderPlayKey] = useState(0);
  const [introPhase, setIntroPhase] = useState<IntroPhase>(() =>
    showLoader ? 'active' : 'done'
  );

  const [route, setRoute] = useState<RouteId>('home');
  const [collectionFilter, setCollectionFilter] = useState<CategoryId>('all');
  const [preselectedFabricId, setPreselectedFabricId] = useState<string | null>(null);

  const [bgOverrides, setBgOverrides] = useState<Record<string, string>>(() =>
    loadBackgroundOverrides()
  );
  const [statusOverrides, setStatusOverrides] = useState<Record<string, boolean>>(() =>
    loadStatusOverrides()
  );
  const [customCutouts, setCustomCutouts] = useState<Record<string, string>>(() =>
    loadCustomCutouts()
  );

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [wishlistIds, setWishlistIds] = useState<string[]>(['camel-tailored-overcoat']);
  const [bagItems, setBagItems] = useState<BagItem[]>([]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [sizeGuideState, setSizeGuideState] = useState<{
    open: boolean;
    category?: CategoryId;
    onApply?: (size: string) => void;
  }>({ open: false });
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Derive active published catalog from data source + admin publish/archive overrides
  const publishedProducts = useMemo(() => {
    return ALL_PRODUCTS.filter((p) =>
      statusOverrides[p.id] !== undefined ? statusOverrides[p.id] : p.published
    ).sort((a, b) => a.order - b.order);
  }, [statusOverrides]);

  // Compute the exact radial background palette of the first garment in the homepage carousel
  // so the intro's 3.8-4.6s circular colour spread blends seamlessly into the live homepage stage
  const firstHeroPalette = useMemo(() => {
    const first = publishedProducts[0] ?? ALL_PRODUCTS[0];
    return buildStagePalette(
      first.garmentColorHex,
      first.backdropLabel,
      bgOverrides[first.id] || first.backgroundColorOverride,
      first.preferLightStage
    );
  }, [publishedProducts, bgOverrides]);

  useEffect(() => {
    if (!toastMessage) return;
    const id = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(id);
  }, [toastMessage]);

  useEffect(() => {
    bindAtelierAudioUnlock();
  }, []);

  const handleFinishLoader = useCallback(() => {
    setShowLoader(false);
    setIntroPhase('done');
    markIntroSeenInSession();
  }, []);

  const handleReplayIntro = () => {
    unlockAtelierAudio();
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
    if (category) setCollectionFilter(category);
    if (nextRoute !== 'fabrics') setPreselectedFabricId(null);
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleChangeBgOverride = (productId: string, hex: string | null) => {
    setBgOverrides((prev) => {
      const next = { ...prev };
      if (!hex) {
        delete next[productId];
      } else {
        next[productId] = hex;
      }
      saveBackgroundOverrides(next);
      return next;
    });
  };

  const handleTogglePublished = (productId: string, nextPublished: boolean) => {
    setStatusOverrides((prev) => {
      const next = { ...prev, [productId]: nextPublished };
      saveStatusOverrides(next);
      return next;
    });
    setToastMessage(nextPublished ? 'Piece published to carousel' : 'Piece archived');
  };

  const handleResetAllOverrides = () => {
    setBgOverrides({});
    saveBackgroundOverrides({});
    setToastMessage('Reset all background colour overrides to auto');
  };

  const handleSaveCustomCutout = (productId: string, dataUrl: string | null) => {
    setCustomCutouts((prev) => {
      const next = { ...prev };
      if (!dataUrl) {
        delete next[productId];
      } else {
        next[productId] = dataUrl;
      }
      saveCustomCutouts(next);
      return next;
    });
    setToastMessage(dataUrl ? 'Approved transparent garment cutout' : 'Reverted to default cutout');
  };

  const handleToggleWishlist = (id: string) => {
    setWishlistIds((prev) => {
      const exists = prev.includes(id);
      setToastMessage(exists ? 'Removed from wishlist' : 'Saved to wishlist');
      return exists ? prev.filter((item) => item !== id) : [...prev, id];
    });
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
    const unitPrice =
      payload.unitPrice !== undefined ? payload.unitPrice : payload.product.price;
    const notes = payload.customNotes || payload.customMeasurements || '';
    const monoSig = payload.monogram?.initials
      ? `${payload.monogram.initials}-${payload.monogram.placement}-${payload.monogram.style}-${payload.monogram.thread}`
      : 'none';
    const key = `${payload.product.id}__${payload.fabric?.id || 'default'}__${payload.colour}__${payload.size}__${notes}__${monoSig}`;

    setBagItems((prev) => {
      const existing = prev.find((i) => i.key === key);
      if (existing) {
        return prev.map((i) => (i.key === key ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [
        ...prev,
        {
          key,
          product: payload.product,
          fabric: payload.fabric,
          colour: payload.colour,
          size: payload.size,
          customNotes: notes || undefined,
          monogram: payload.monogram,
          unitPrice,
          quantity: 1,
        },
      ];
    });
    unlockAtelierAudio();
    playBagChime();
    setToastMessage(`Added ${payload.product.name} to bespoke bag`);
    setBagOpen(true);
  };

  const handleUpdateQty = (key: string, delta: number) => {
    setBagItems((prev) =>
      prev
        .map((i) => (i.key === key ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0)
    );
  };

  const handleUpdateBagItemMonogram = (
    key: string,
    monogram: MonogramSpec | undefined
  ) => {
    setBagItems((prev) =>
      prev.map((i) => (i.key === key ? { ...i, monogram } : i))
    );
  };

  const handleRemoveBagItem = (key: string) => {
    setBagItems((prev) => prev.filter((i) => i.key !== key));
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
          currentRoute={route}
          onNavigate={(r) => handleNavigate(r)}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenWishlist={() => setWishlistOpen(true)}
          onOpenBag={() => setBagOpen(true)}
          wishlistCount={wishlistIds.length}
          bagCount={totalBagCount}
          introPhase={introPhase}
        />

        <main className={`flex-1 w-full ${route === 'home' ? '' : 'pt-20 lg:pt-24'}`}>
          {route === 'home' && (
            <HomeView
              products={publishedProducts}
              bgOverrides={bgOverrides}
              customCutouts={customCutouts}
              introPhase={introPhase}
              onNavigate={handleNavigate}
              onReplayIntro={handleReplayIntro}
              onSelectProduct={(p) => setSelectedProduct(p)}
            />
          )}

          {route === 'collection' && (
            <CollectionView
              products={publishedProducts}
              customCutouts={customCutouts}
              initialCategory={collectionFilter}
              wishlistIds={wishlistIds}
              onToggleWishlist={handleToggleWishlist}
              onSelectProduct={(p) => setSelectedProduct(p)}
            />
          )}

          {route === 'fabrics' && (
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

          {route === 'admin' && (
            <CatalogAdminView
              allProducts={ALL_PRODUCTS}
              bgOverrides={bgOverrides}
              statusOverrides={statusOverrides}
              customCutouts={customCutouts}
              onChangeBgOverride={handleChangeBgOverride}
              onTogglePublished={handleTogglePublished}
              onSaveCustomCutout={handleSaveCustomCutout}
              onResetAllOverrides={handleResetAllOverrides}
              onBackToCarousel={() => handleNavigate('home')}
            />
          )}

          {route === 'philosophy' && <PhilosophyView onNavigate={(r) => handleNavigate(r)} />}

          {route === 'consultation' && <ConsultationView />}

          {route !== 'home' &&
            route !== 'collection' &&
            route !== 'fabrics' &&
            route !== 'admin' &&
            route !== 'philosophy' &&
            route !== 'consultation' && (
              <InfoPageView route={route} onNavigate={(r) => handleNavigate(r)} />
            )}
        </main>

        {route !== 'home' && <Footer onNavigate={(r) => handleNavigate(r)} />}
      </div>

      {/* Interactive Overlays */}
      <ProductDetailModal
        key={selectedProduct?.id || 'closed'}
        product={selectedProduct}
        customCutoutUrl={selectedProduct ? customCutouts[selectedProduct.id] : undefined}
        isWishlisted={selectedProduct ? wishlistIds.includes(selectedProduct.id) : false}
        onClose={() => setSelectedProduct(null)}
        onToggleWishlist={handleToggleWishlist}
        onAddToBag={handleAddToBag}
        onInspectFabric={(fabricId) => {
          setPreselectedFabricId(fabricId);
          setRoute('fabrics');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenSizeGuide={(cat, onApply) =>
          setSizeGuideState({ open: true, category: cat, onApply })
        }
      />

      <SearchOverlay
        open={searchOpen}
        products={publishedProducts}
        customCutouts={customCutouts}
        onClose={() => setSearchOpen(false)}
        onSelectProduct={(p) => setSelectedProduct(p)}
        onSelectFabric={(fabricId) => {
          setPreselectedFabricId(fabricId);
          setRoute('fabrics');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <WishlistDrawer
        open={wishlistOpen}
        wishlistIds={wishlistIds}
        customCutouts={customCutouts}
        onClose={() => setWishlistOpen(false)}
        onToggleWishlist={handleToggleWishlist}
        onSelectProduct={(p) => setSelectedProduct(p)}
      />

      <BagDrawer
        open={bagOpen}
        items={bagItems}
        customCutouts={customCutouts}
        onClose={() => setBagOpen(false)}
        onUpdateQty={handleUpdateQty}
        onUpdateItemMonogram={handleUpdateBagItemMonogram}
        onRemoveItem={handleRemoveBagItem}
        onClearBag={() => setBagItems([])}
      />

      <SizeGuideModal
        open={sizeGuideState.open}
        initialCategory={sizeGuideState.category}
        canApplySize={Boolean(sizeGuideState.onApply)}
        onApplySize={(size) => {
          sizeGuideState.onApply?.(size);
          setToastMessage(`Selected size ${size}`);
        }}
        onBookConsultation={() => {
          setSelectedProduct(null);
          handleNavigate('consultation');
        }}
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
