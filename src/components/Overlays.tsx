import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  Eye,
  FileText,
  Minus,
  PenTool,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatINR, type FabricBolt, type Product } from '../data/catalog';
import { api, ApiError } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import {
  collectPayment,
  forgetIdempotencyKey,
  placeCommission,
  type CheckoutResponse,
} from '../lib/checkout';
import { SessionError, useSession } from '../lib/session';
import {
  createDefaultMonogram,
  formatMonogramSummary,
  getPlacementMeta,
  getThreadMeta,
  type MonogramSpec,
} from '../utils/monogram';
import {
  GarmentMonogramStage,
  MonogramControls,
  MonogramThumbnailOverlay,
} from './MonogramPreview';
import { ProductPicture } from './ProductPicture';

export interface BagItem {
  key: string;
  product: Product;
  fabric?: FabricBolt;
  colour: string;
  size: string;
  customNotes?: string;
  monogram?: MonogramSpec;
  unitPrice: number | null;
  quantity: number;
}

interface CommissionExportContext {
  fabricById: Map<string, FabricBolt>;
  items: BagItem[];
  subtotal: number | null;
  orderNumber?: string;
  patronName?: string;
  patronEmail?: string;
  patronPhone?: string;
}

function buildCommissionSummaryText({
  fabricById,
  items,
  subtotal,
  orderNumber,
  patronName,
  patronEmail,
  patronPhone,
}: CommissionExportContext): string {
  const divider = '============================================================';
  const thinRule = '------------------------------------------------------------';
  const issuedDate = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const totalPieces = items.reduce((sum, item) => sum + item.quantity, 0);

  const lines: string[] = [
    divider,
    'CASA CIMELIO — BESPOKE GARMENT COMMISSION SUMMARY',
    divider,
    `Date:           ${issuedDate}`,
    `Reference:      ${orderNumber ? `Order #${orderNumber}` : 'Atelier Draft Folio'}`,
  ];

  if (patronName) lines.push(`Patron:         ${patronName}`);
  if (patronPhone) lines.push(`Phone:          ${patronPhone}`);
  if (patronEmail) lines.push(`Email:          ${patronEmail}`);

  lines.push(thinRule, `COMMISSIONED PIECES (${totalPieces})`, thinRule);

  items.forEach((item, idx) => {
    const bolt =
      item.fabric ||
      fabricById.get(item.product.fabricId) ||
      null;
    const itemIndex = String(idx + 1).padStart(2, '0');
    const lineTotal =
      item.unitPrice === null
        ? 'Price to confirm'
        : formatINR(item.unitPrice * item.quantity);

    lines.push(`${itemIndex}. ${item.product.name} (${item.product.categoryLabel})`);
    lines.push(`    Quantity:    ${item.quantity}`);
    lines.push(`    Colourway:   ${item.colour}`);
    lines.push(`    Cut / Size:  ${item.size}`);

    if (bolt) {
      lines.push(`    Cloth:       ${bolt.name} (${bolt.composition})`);
      if (bolt.weight && bolt.weight !== 'To confirm') {
        lines.push(`    Weight:      ${bolt.weight}`);
      }
    } else {
      lines.push(`    Cloth:       ${item.product.fabricName}`);
    }

    if (item.monogram && item.monogram.initials.trim()) {
      lines.push(
        `    Monogram:    ${formatMonogramSummary(item.monogram, item.product.category)}`
      );
    }

    if (item.customNotes) {
      lines.push(`    Notes:       ${item.customNotes}`);
    }

    lines.push(`    Line Total:  ${lineTotal}`);
    if (idx < items.length - 1) {
      lines.push('');
    }
  });

  lines.push(
    thinRule,
    `Total Pieces:   ${totalPieces}`,
    `Subtotal:       ${formatINR(subtotal)}`,
    'Courier:        Complimentary insured courier across India',
    'Production:     Made to order in our Indian atelier',
    divider
  );

  return lines.join('\n');
}

/* 1. SEARCH OVERLAY */
export function SearchOverlay({
  open,
  products,
  customCutouts,
  onClose,
  onSelectProduct,
  onSelectFabric,
}: {
  open: boolean;
  products: Product[];
  customCutouts: Record<string, string>;
  onClose: () => void;
  onSelectProduct: (product: Product) => void;
  onSelectFabric: (fabricId: string) => void;
}) {
  const { fabrics: FABRIC_BOLTS, fabricById } = useCatalog();
  const [query, setQuery] = useState('');
  // Server-side, typo-tolerant matches ("turtelneck") for the current query, by id.
  const [remote, setRemote] = useState<{ q: string; products: string[]; fabrics: string[] } | null>(null);

  useEffect(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      api<{ products: string[]; fabrics: string[] }>(`/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        .then((r) => setRemote({ q, products: r.products ?? [], fabrics: r.fabrics ?? [] }))
        .catch(() => undefined); // local matches still show
    }, 180);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [query]);

  const { matchedProducts, matchedFabrics } = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return {
        matchedProducts: products.slice(0, 4),
        matchedFabrics: FABRIC_BOLTS.slice(0, 2),
      };
    }
    // Instant local substring matches first, then the server's fuzzy matches appended.
    const localProducts = products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.categoryLabel.toLowerCase().includes(q) ||
        p.colourway.toLowerCase().includes(q) ||
        p.fabricName.toLowerCase().includes(q)
    );
    const localFabrics = FABRIC_BOLTS.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.composition.toLowerCase().includes(q) ||
        b.weave.toLowerCase().includes(q)
    );
    if (remote?.q !== q) return { matchedProducts: localProducts, matchedFabrics: localFabrics };
    const byId = new Map(products.map((p) => [p.id, p]));
    const extraProducts = remote.products
      .map((id) => byId.get(id))
      .filter((p): p is Product => Boolean(p) && !localProducts.includes(p as Product));
    const extraFabrics = remote.fabrics
      .map((id) => fabricById.get(id))
      .filter((b): b is FabricBolt => Boolean(b) && !localFabrics.includes(b as FabricBolt));
    return {
      matchedProducts: [...localProducts, ...extraProducts],
      matchedFabrics: [...localFabrics, ...extraFabrics],
    };
  }, [products, query, remote, FABRIC_BOLTS, fabricById]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-primary/35 backdrop-blur-xs flex items-start justify-center pt-16 sm:pt-24 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-surface border border-outline-variant rounded-md p-6 shadow-lg"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Search Casa Cimelio"
      >
        <div className="flex items-center gap-3 border-b border-outline-variant pb-3">
          <Search className="w-5 h-5 text-on-surface-variant shrink-0" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search overcoats, turtlenecks, knit polos, flannel trousers, cashmere..."
            className="flex-1 bg-transparent font-body text-[15px] text-on-surface placeholder:text-outline focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-outline-variant text-on-surface hover:border-primary cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="pt-5 flex flex-col gap-5 max-h-[60vh] overflow-y-auto">
          <div>
            <span className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary pb-2">
              Garments ({matchedProducts.length})
            </span>
            {matchedProducts.length === 0 ? (
              <p className="font-body text-[14px] text-on-surface-variant">
                No matching silhouettes found.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {matchedProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectProduct(p);
                    }}
                    className="flex items-center gap-3 p-2.5 rounded-md border border-outline-variant bg-surface-container-low hover:border-primary text-left cursor-pointer transition-colors"
                  >
                    <div className="w-12 aspect-[4/5] shrink-0 bg-transparent flex items-center justify-center">
                      <ProductPicture
                        product={p}
                        customCutoutUrl={customCutouts[p.id]}
                        shadowTone="subtle"
                        sizes="48px"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-headline text-[16px] font-semibold text-on-surface truncate">
                        {p.name}
                      </p>
                      <p className="font-body text-[12px] text-on-surface-variant">
                        {p.colourway} · <span className="tabular-nums">{formatINR(p.price)}</span>
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <span className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary pb-2">
              Cloth Bolts ({matchedFabrics.length})
            </span>
            {matchedFabrics.length === 0 ? (
              <p className="font-body text-[14px] text-on-surface-variant">
                No matching mill bolts found.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {matchedFabrics.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectFabric(b.id);
                    }}
                    className="p-3 rounded-md border border-outline-variant bg-surface-container-low hover:border-primary text-left cursor-pointer transition-colors"
                  >
                    <p className="font-headline text-[16px] font-semibold text-on-surface">
                      {b.name}
                    </p>
                    <p className="font-body text-[12px] text-on-surface-variant">
                      {b.weight} · {b.weave}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* 2. WISHLIST DRAWER */
export function WishlistDrawer({
  open,
  wishlistIds,
  customCutouts,
  onClose,
  onToggleWishlist,
  onSelectProduct,
}: {
  open: boolean;
  wishlistIds: string[];
  customCutouts: Record<string, string>;
  onClose: () => void;
  onToggleWishlist: (id: string) => void;
  onSelectProduct: (product: Product) => void;
}) {
  const { products: allProducts } = useCatalog();
  if (!open) return null;

  const items = allProducts.filter((p) => wishlistIds.includes(p.id));

  return (
    <div
      className="fixed inset-0 z-50 bg-primary/35 backdrop-blur-xs flex justify-end"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full bg-surface border-l border-outline-variant p-6 flex flex-col justify-between"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Saved Wishlist"
      >
        <div className="flex flex-col gap-5 overflow-y-auto">
          <div className="flex items-center justify-between border-b border-outline-variant pb-4">
            <div>
              <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
                Saved Patron Archive
              </span>
              <h2 className="font-display text-[28px] leading-[34px] font-medium text-on-surface">
                Wishlist ({items.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close wishlist"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-outline-variant text-on-surface hover:border-primary cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {items.length === 0 ? (
            <div className="py-12 text-center flex flex-col gap-3">
              <p className="font-headline text-[20px] text-on-surface">Your wishlist is empty.</p>
              <p className="font-body text-[14px] text-on-surface-variant">
                Select the heart on any garment in The Collection to bookmark silhouettes for your next fitting.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3.5 p-3 rounded-md border border-outline-variant bg-surface-container-low"
                >
                  <div className="w-16 aspect-[4/5] shrink-0 bg-transparent flex items-center justify-center">
                    <ProductPicture
                      product={item}
                      customCutoutUrl={customCutouts[item.id]}
                      shadowTone="subtle"
                      sizes="64px"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-headline text-[17px] font-semibold text-on-surface truncate">
                      {item.name}
                    </h3>
                    <p className="font-body text-[12px] text-on-surface-variant">
                      {item.colourway} · <span className="tabular-nums">{formatINR(item.price)}</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectProduct(item);
                      }}
                      className="mt-1.5 font-label text-[11px] font-semibold uppercase tracking-[1px] text-secondary hover:text-primary underline underline-offset-4 cursor-pointer"
                    >
                      Configure &amp; Order
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleWishlist(item.id)}
                    aria-label={`Remove ${item.name} from wishlist`}
                    className="p-2 text-on-surface-variant hover:text-error cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* 3. BESPOKE BAG & PATRON CHECKOUT DRAWER */
export function BagDrawer({
  open,
  items,
  customCutouts,
  onClose,
  onUpdateQty,
  onUpdateItemMonogram,
  onRemoveItem,
  onOrderPlaced,
  onViewCommission,
  onBookConsultation,
}: {
  open: boolean;
  items: BagItem[];
  customCutouts: Record<string, string>;
  onClose: () => void;
  onUpdateQty: (key: string, delta: number) => void;
  onUpdateItemMonogram: (key: string, monogram: MonogramSpec | undefined) => void;
  onRemoveItem: (key: string) => void;
  /** The commission is paid: these bag lines became the order. */
  onOrderPlaced: (lineKeys: string[]) => void;
  onViewCommission: (reference: string) => void;
  onBookConsultation: () => void;
}) {
  const { fabricById, settings } = useCatalog();
  const { patron, sendCode, verifyCode } = useSession();
  const [checkoutMode, setCheckoutMode] = useState(false);
  const [patronName, setPatronName] = useState('');
  const [patronPhone, setPatronPhone] = useState('');
  const [patronEmail, setPatronEmail] = useState('');
  const [patronAddress, setPatronAddress] = useState('');
  const [expandedMonogramKey, setExpandedMonogramKey] = useState<string | null>(null);
  const [showSummaryPreview, setShowSummaryPreview] = useState(false);
  const [copiedState, setCopiedState] = useState(false);
  const [downloadedState, setDownloadedState] = useState(false);
  // Email-code verification + payment (approved addition A/B).
  const [checkoutStep, setCheckoutStep] = useState<'details' | 'code'>('details');
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState('');
  const [resendAvailableAt, setResendAvailableAt] = useState(0);
  const [busy, setBusy] = useState<null | 'code' | 'order' | 'payment'>(null);
  const [checkoutError, setCheckoutError] = useState<{ message: string; consult?: boolean } | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<{
    orderNumber: string;
    total: number | null;
    patronName: string;
    patronEmail?: string;
    patronPhone?: string;
    items: BagItem[];
  } | null>(null);
  const prefersReducedMotion = useReducedMotion();

  const hasUnpricedItem = items.some((item) => item.unitPrice === null);
  const subtotal: number | null = hasUnpricedItem
    ? null
    : items.reduce((sum, item) => sum + (item.unitPrice ?? 0) * item.quantity, 0);

  const exportSource: CommissionExportContext | null = confirmedOrder
    ? {
        fabricById,
        items: confirmedOrder.items,
        subtotal: confirmedOrder.total,
        orderNumber: confirmedOrder.orderNumber,
        patronName: confirmedOrder.patronName,
        patronEmail: confirmedOrder.patronEmail,
        patronPhone: confirmedOrder.patronPhone,
      }
    : items.length > 0
      ? {
          fabricById,
          items,
          subtotal,
          patronName: patronName.trim() || undefined,
          patronEmail: patronEmail.trim() || undefined,
          patronPhone: patronPhone.trim() || undefined,
        }
      : null;

  const formattedSummary = exportSource
    ? buildCommissionSummaryText(exportSource)
    : '';

  const handleDownloadSummary = () => {
    if (!formattedSummary) return;
    const blob = new Blob([formattedSummary], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const fileTag = confirmedOrder
      ? confirmedOrder.orderNumber.toLowerCase()
      : 'commission-summary';
    link.download = `casa-cimelio-${fileTag}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setDownloadedState(true);
    window.setTimeout(() => setDownloadedState(false), 2200);
  };

  const handleCopySummary = async () => {
    if (!formattedSummary) return;
    try {
      await navigator.clipboard.writeText(formattedSummary);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = formattedSummary;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedState(true);
    window.setTimeout(() => setCopiedState(false), 2200);
  };

  // Prefill the email for a signed-in patron (they skip the code step).
  useEffect(() => {
    if (patron && !patronEmail) setPatronEmail(patron.email);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patron]);

  const unpricedNote = {
    message:
      'One or more pieces in your bag are priced individually. Please book a design consultation and our atelier will prepare your quotation.',
    consult: true,
  };

  const describeError = (err: unknown): { message: string; consult?: boolean } => {
    if (err instanceof ApiError && err.code === 'UNPRICED_ITEM') return unpricedNote;
    if (err instanceof ApiError || err instanceof SessionError) return { message: err.message };
    return { message: 'Something went wrong on our side. Please try again in a moment.' };
  };

  const sendVerificationCode = async (email: string) => {
    setBusy('code');
    try {
      await sendCode(email);
      setCodeSentTo(email);
      setVerificationCode('');
      setCheckoutStep('code');
      setResendAvailableAt(Date.now() + 30_000);
    } finally {
      setBusy(null);
    }
  };

  const finishOrder = async () => {
    const snapshot = [...items];
    const contact = {
      fullName: patronName.trim(),
      phone: patronPhone.trim(),
      email: patronEmail.trim().toLowerCase(),
      address: patronAddress.trim(),
    };
    const lines = snapshot.map((item) => ({
      lineKey: item.key,
      productId: item.product.id,
      fabricId: item.fabric?.id ?? item.product.fabricId,
      colour: item.colour,
      size: item.size as 'S' | 'M' | 'L' | 'XL' | 'Made-to-Measure',
      notes: item.customNotes ?? '',
      monogram:
        item.monogram && /^[A-Z]{1,3}$/.test(item.monogram.initials.trim())
          ? { ...item.monogram, initials: item.monogram.initials.trim() }
          : null,
      quantity: item.quantity,
    }));

    setBusy('order');
    let order: CheckoutResponse;
    try {
      order = await placeCommission({ contact, lines });
    } finally {
      setBusy(null);
    }

    setBusy('payment');
    let outcome;
    try {
      outcome = await collectPayment(order);
    } finally {
      setBusy(null);
    }
    if (outcome === 'dismissed') {
      setCheckoutError({
        message: `Payment was not completed. Commission ${order.reference} is held for ${settings.pending_payment_minutes} minutes; select the button below to complete payment.`,
      });
      return;
    }

    forgetIdempotencyKey();
    setConfirmedOrder({
      orderNumber: order.reference,
      total: order.totalPaise / 100,
      patronName: contact.fullName || 'Patron',
      patronEmail: contact.email,
      patronPhone: contact.phone || undefined,
      items: snapshot,
    });
    onOrderPlaced(snapshot.map((i) => i.key));
    setCheckoutMode(false);
    setCheckoutStep('details');
    setCodeSentTo(null);
    setVerificationCode('');
    setShowSummaryPreview(false);
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setCheckoutError(null);
    if (hasUnpricedItem) {
      setCheckoutError(unpricedNote);
      return;
    }
    const email = patronEmail.trim().toLowerCase();
    try {
      if (checkoutStep === 'details') {
        if (patron?.email === email) {
          await finishOrder();
        } else {
          await sendVerificationCode(email);
        }
        return;
      }
      setBusy('code');
      try {
        await verifyCode(codeSentTo ?? email, verificationCode);
      } finally {
        setBusy(null);
      }
      setCheckoutStep('details');
      await finishOrder();
    } catch (err) {
      setCheckoutError(describeError(err));
    }
  };

  const handleResendCode = async () => {
    if (busy || Date.now() < resendAvailableAt || !codeSentTo) return;
    setCheckoutError(null);
    try {
      await sendVerificationCode(codeSentTo);
    } catch (err) {
      setCheckoutError(describeError(err));
    }
  };

  const renderExportControls = () => (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={handleDownloadSummary}
          className="inline-flex items-center justify-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-low px-3.5 py-2.5 font-label text-[11px] font-semibold uppercase tracking-[0.9px] text-on-surface hover:border-primary transition-colors cursor-pointer"
        >
          {downloadedState ? (
            <Check className="w-3.5 h-3.5 text-secondary shrink-0" />
          ) : (
            <Download className="w-3.5 h-3.5 text-secondary shrink-0" />
          )}
          <span>{downloadedState ? 'Exported .txt' : 'Export .txt'}</span>
        </button>

        <button
          type="button"
          onClick={handleCopySummary}
          className="inline-flex items-center justify-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-low px-3.5 py-2.5 font-label text-[11px] font-semibold uppercase tracking-[0.9px] text-on-surface hover:border-primary transition-colors cursor-pointer"
        >
          {copiedState ? (
            <Check className="w-3.5 h-3.5 text-secondary shrink-0" />
          ) : (
            <Copy className="w-3.5 h-3.5 text-secondary shrink-0" />
          )}
          <span>{copiedState ? 'Copied' : 'Copy Summary'}</span>
        </button>
      </div>

      <button
        type="button"
        onClick={() => setShowSummaryPreview((v) => !v)}
        aria-expanded={showSummaryPreview}
        className="inline-flex items-center justify-center gap-1.5 font-label text-[10.5px] font-semibold uppercase tracking-[1px] text-on-surface-variant hover:text-primary transition-colors cursor-pointer py-0.5"
      >
        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
        <span>
          {showSummaryPreview
            ? 'Hide text breakdown'
            : 'Preview formatted text breakdown'}
        </span>
      </button>

      {showSummaryPreview && (
        <pre className="w-full max-h-52 overflow-auto rounded-md border border-outline-variant bg-surface-container-low p-3.5 font-mono text-[11px] leading-[17px] text-on-surface whitespace-pre">
          {formattedSummary}
        </pre>
      )}
    </div>
  );

  const editorialEase = [0.22, 1, 0.36, 1] as const;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="bag-drawer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.12 : 0.24, ease: editorialEase }}
          className="fixed inset-0 z-50 bg-primary/35 backdrop-blur-xs flex justify-end"
          onClick={onClose}
        >
          <motion.div
            key="bag-drawer-panel"
            initial={prefersReducedMotion ? { opacity: 0 } : { x: '100%', opacity: 0.96 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { x: 0, opacity: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { x: '100%', opacity: 0.96 }}
            transition={{ duration: prefersReducedMotion ? 0.15 : 0.32, ease: editorialEase }}
            className="w-full max-w-md h-full bg-surface border-l border-outline-variant p-6 flex flex-col justify-between overflow-y-auto overflow-x-hidden"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Bespoke Order Bag"
          >
            <div className="flex flex-col gap-5">
          <div className="flex items-center justify-between border-b border-outline-variant pb-4">
            <div>
              <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
                Atelier Order Folio
              </span>
              <h2 className="font-display text-[28px] leading-[34px] font-medium text-on-surface">
                Bespoke Bag
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close bespoke bag"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-outline-variant text-on-surface hover:border-primary cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {confirmedOrder ? (
            <div className="rounded-md border border-outline-variant bg-surface-container-low p-5 flex flex-col gap-4">
              <div className="flex items-center gap-2 text-secondary">
                <Check className="w-5 h-5" />
                <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px]">
                  Commission Confirmed
                </span>
              </div>
              <h3 className="font-display text-[24px] leading-[30px] font-medium text-on-surface">
                Order #{confirmedOrder.orderNumber} Confirmed — Preparing Pattern
              </h3>
              <p className="font-body text-[14px] leading-[22px] text-on-surface-variant">
                Thank you, {confirmedOrder.patronName}. Our pattern cutter has received your specifications. Total commissioned:{' '}
                <strong className="text-on-surface tabular-nums">
                  {formatINR(confirmedOrder.total)}
                </strong>
                .
              </p>

              {confirmedOrder.items.some((it) => it.monogram?.initials) && (
                <div className="border-t border-outline-variant/75 pt-3 flex flex-col gap-1.5">
                  <span className="font-label text-[10px] font-semibold uppercase tracking-[1.1px] text-on-surface-variant">
                    Monogram Specifications
                  </span>
                  {confirmedOrder.items
                    .filter((it) => it.monogram?.initials)
                    .map((it) => (
                      <div
                        key={it.key}
                        className="flex items-center gap-2 font-body text-[12px] text-on-surface"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-outline-variant shrink-0"
                          style={{
                            backgroundColor: getThreadMeta(it.monogram!.thread).hex,
                          }}
                        />
                        <span className="truncate">
                          {it.product.shortName}:{' '}
                          {formatMonogramSummary(it.monogram!, it.product.category)}
                        </span>
                      </div>
                    ))}
                </div>
              )}

              <div className="border-t border-outline-variant pt-3.5">
                {renderExportControls()}
              </div>

              <button
                type="button"
                onClick={() => {
                  const ref = confirmedOrder.orderNumber;
                  setConfirmedOrder(null);
                  setShowSummaryPreview(false);
                  onViewCommission(ref);
                }}
                className="w-fit font-label text-[11px] font-semibold uppercase tracking-[1px] text-secondary hover:text-primary underline underline-offset-4 cursor-pointer"
              >
                View commission status
              </button>

              <button
                type="button"
                onClick={() => {
                  setConfirmedOrder(null);
                  setShowSummaryPreview(false);
                  onClose();
                }}
                className="rounded-full bg-primary text-on-primary px-5 py-2.5 font-label text-[12px] font-semibold uppercase tracking-[1px] hover:bg-secondary transition-colors cursor-pointer"
              >
                Return to Atelier
              </button>
            </div>
          ) : checkoutMode && items.length > 0 ? (
            <form onSubmit={handleCheckoutSubmit} className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
                  Patron Verification &amp; Dispatch
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCheckoutMode(false);
                    setCheckoutError(null);
                  }}
                  className="font-label text-[11px] font-semibold uppercase tracking-[1px] text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  Back to bag
                </button>
              </div>
              <input
                type="text"
                required
                value={patronName}
                onChange={(e) => setPatronName(e.target.value)}
                placeholder="Full Name"
                className="w-full rounded-md border border-outline-variant bg-surface-container-low px-3.5 py-2.5 text-[14px]"
              />
              <input
                type="tel"
                required
                value={patronPhone}
                onChange={(e) => setPatronPhone(e.target.value)}
                placeholder="Phone Number (+91)"
                className="w-full rounded-md border border-outline-variant bg-surface-container-low px-3.5 py-2.5 text-[14px]"
              />
              <input
                type="email"
                required
                value={patronEmail}
                onChange={(e) => {
                  setPatronEmail(e.target.value);
                  if (checkoutStep === 'code') {
                    setCheckoutStep('details');
                    setCodeSentTo(null);
                  }
                }}
                autoComplete="email"
                placeholder="Email Address"
                className="w-full rounded-md border border-outline-variant bg-surface-container-low px-3.5 py-2.5 text-[14px]"
              />
              <textarea
                required
                rows={3}
                value={patronAddress}
                onChange={(e) => setPatronAddress(e.target.value)}
                placeholder="Delivery Address & PIN Code"
                className="w-full rounded-md border border-outline-variant bg-surface-container-low px-3.5 py-2.5 text-[14px]"
              />
              <div className="rounded-md bg-surface-container p-3 text-[12px] text-on-surface-variant">
                Complimentary insured courier across India. Payment is settled in full when you place your commission; cancel free of charge until cutting begins.
              </div>
              {checkoutStep === 'code' && codeSentTo && (
                <div className="flex flex-col gap-2">
                  <p className="font-body text-[12px] text-on-surface-variant">
                    We sent a 6-digit code to <strong className="text-on-surface">{codeSentTo}</strong>. Enter it to verify your email.
                  </p>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    autoFocus
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6-digit code"
                    aria-label="6-digit email code"
                    className="w-full rounded-md border border-outline-variant bg-surface-container-low px-3.5 py-2.5 text-[14px] tabular-nums tracking-[0.3em]"
                  />
                  <button
                    type="button"
                    onClick={handleResendCode}
                    disabled={Boolean(busy)}
                    className="w-fit font-label text-[11px] font-semibold uppercase tracking-[1px] text-secondary hover:text-primary underline underline-offset-4 cursor-pointer"
                  >
                    Resend code
                  </button>
                </div>
              )}
              {checkoutError && (
                <div role="alert" className="font-body text-[12px] leading-[18px] text-error">
                  {checkoutError.message}
                  {checkoutError.consult && (
                    <>
                      {' '}
                      <button
                        type="button"
                        onClick={onBookConsultation}
                        className="font-label text-[11px] font-semibold uppercase tracking-[1px] text-secondary hover:text-primary underline underline-offset-4 cursor-pointer"
                      >
                        Book a design consultation
                      </button>
                    </>
                  )}
                </div>
              )}
              <button
                type="submit"
                disabled={Boolean(busy)}
                aria-busy={Boolean(busy)}
                className="w-full rounded-full bg-primary text-on-primary px-6 py-3.5 font-label text-[13px] font-semibold uppercase tracking-[0.8px] hover:bg-secondary cursor-pointer"
              >
                {busy === 'code'
                  ? 'Verifying email…'
                  : busy === 'order'
                    ? 'Placing commission…'
                    : busy === 'payment'
                      ? 'Awaiting payment…'
                      : checkoutStep === 'code'
                        ? `Verify & Place Commission · ${formatINR(subtotal)}`
                        : `Place Made-to-Order Commission · ${formatINR(subtotal)}`}
              </button>
            </form>
          ) : (
            <div className="relative flex flex-col gap-3">
              <AnimatePresence mode="popLayout">
                {items.length === 0 ? (
                  <motion.div
                    key="bag-empty-state"
                    layout="position"
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
                    animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                    transition={{
                      duration: prefersReducedMotion ? 0.14 : 0.28,
                      ease: editorialEase,
                    }}
                    className="py-12 text-center flex flex-col gap-3"
                  >
                    <p className="font-headline text-[20px] text-on-surface">
                      No garments commissioned yet.
                    </p>
                    <p className="font-body text-[14px] text-on-surface-variant">
                      Explore The Collection or select a cloth bolt in The Cloth Library to begin a made-to-order piece.
                    </p>
                  </motion.div>
                ) : (
                  items.map((item, idx) => {
                    const isPreviewOpen = expandedMonogramKey === item.key;
                    const itemColourHex =
                      item.product.colourways.find((c) => c.name === item.colour)?.hex ||
                      item.fabric?.swatches.find((s) => s.name === item.colour)?.hex ||
                      item.product.garmentColorHex;
                    const activeMonogram =
                      item.monogram && item.monogram.initials.trim().length > 0
                        ? item.monogram
                        : null;

                    return (
                      <motion.div
                        key={item.key}
                        layout={prefersReducedMotion ? false : 'position'}
                        initial={
                          prefersReducedMotion
                            ? { opacity: 0 }
                            : { opacity: 0, y: 16, scale: 0.97 }
                        }
                        animate={
                          prefersReducedMotion
                            ? { opacity: 1 }
                            : { opacity: 1, y: 0, scale: 1 }
                        }
                        exit={
                          prefersReducedMotion
                            ? { opacity: 0 }
                            : { opacity: 0, x: 32, scale: 0.96 }
                        }
                        transition={{
                          duration: prefersReducedMotion ? 0.14 : 0.28,
                          delay: prefersReducedMotion ? 0 : Math.min(idx * 0.035, 0.14),
                          ease: editorialEase,
                          layout: { duration: 0.26, ease: editorialEase },
                        }}
                        className="p-3.5 rounded-md border border-outline-variant bg-surface-container-low flex flex-col gap-3 will-change-transform"
                      >
                        <div className="flex gap-3.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (!item.monogram) {
                                onUpdateItemMonogram(
                                  item.key,
                                  createDefaultMonogram(item.product.category, itemColourHex)
                                );
                              }
                              setExpandedMonogramKey(isPreviewOpen ? null : item.key);
                            }}
                            aria-label={
                              activeMonogram
                                ? `Preview monogram placement on ${item.product.name}`
                                : `Add monogram preview for ${item.product.name}`
                            }
                            className="relative w-16 aspect-[4/5] shrink-0 bg-transparent flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary rounded"
                          >
                            <ProductPicture
                              product={item.product}
                              customCutoutUrl={customCutouts[item.product.id]}
                              shadowTone="subtle"
                              sizes="64px"
                            />
                            {activeMonogram && (
                              <MonogramThumbnailOverlay
                                product={item.product}
                                monogram={activeMonogram}
                              />
                            )}
                          </button>

                          <div className="flex-1 min-w-0 flex flex-col justify-between">
                            <div>
                              <div className="flex items-start justify-between gap-2">
                                <h3 className="font-headline text-[16px] font-semibold text-on-surface">
                                  {item.product.name}
                                </h3>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isPreviewOpen) setExpandedMonogramKey(null);
                                    onRemoveItem(item.key);
                                  }}
                                  aria-label={`Remove ${item.product.name}`}
                                  className="text-on-surface-variant hover:text-error cursor-pointer transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <p className="font-body text-[12px] text-on-surface-variant">
                                {item.colour} · {item.size}
                                {item.fabric ? ` · ${item.fabric.name}` : ''}
                              </p>
                              {item.customNotes && (
                                <p className="font-body text-[11px] text-secondary mt-0.5">
                                  {item.customNotes}
                                </p>
                              )}

                              {/* Monogram Summary & Interactive Placement Preview Trigger */}
                              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                                {activeMonogram ? (
                                  <span className="inline-flex items-center gap-1.5 font-body text-[11.5px] text-on-surface min-w-0">
                                    <span
                                      className="w-2.5 h-2.5 rounded-full border border-outline-variant shrink-0"
                                      style={{
                                        backgroundColor: getThreadMeta(activeMonogram.thread).hex,
                                      }}
                                    />
                                    <span className="truncate">
                                      Monogram &ldquo;{activeMonogram.initials}&rdquo; ·{' '}
                                      {getPlacementMeta(
                                        item.product.category,
                                        activeMonogram.placement
                                      ).shortLabel}
                                    </span>
                                  </span>
                                ) : (
                                  <span className="font-body text-[11px] text-on-surface-variant">
                                    No monogram selected
                                  </span>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!item.monogram) {
                                      onUpdateItemMonogram(
                                        item.key,
                                        createDefaultMonogram(
                                          item.product.category,
                                          itemColourHex
                                        )
                                      );
                                    }
                                    setExpandedMonogramKey(isPreviewOpen ? null : item.key);
                                  }}
                                  aria-expanded={isPreviewOpen}
                                  className="inline-flex items-center gap-1 font-label text-[10px] font-semibold uppercase tracking-[0.9px] text-secondary hover:text-primary underline decoration-outline-variant hover:decoration-primary underline-offset-4 transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  {activeMonogram ? (
                                    <Eye className="w-3 h-3" aria-hidden="true" />
                                  ) : (
                                    <PenTool className="w-3 h-3" aria-hidden="true" />
                                  )}
                                  <span>
                                    {isPreviewOpen
                                      ? 'Hide preview'
                                      : activeMonogram
                                        ? 'Preview placement'
                                        : 'Add monogram'}
                                  </span>
                                </button>
                              </div>
                            </div>

                            <div className="flex items-center justify-between pt-2.5">
                              <div className="inline-flex items-center border border-outline-variant rounded-full bg-surface">
                                <button
                                  type="button"
                                  onClick={() => onUpdateQty(item.key, -1)}
                                  aria-label="Decrease quantity"
                                  className="w-7 h-7 inline-flex items-center justify-center text-on-surface cursor-pointer"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <motion.span
                                  key={item.quantity}
                                  initial={
                                    prefersReducedMotion ? false : { opacity: 0.4, scale: 0.86 }
                                  }
                                  animate={{ opacity: 1, scale: 1 }}
                                  transition={{ duration: 0.16, ease: editorialEase }}
                                  className="px-2 font-body text-[12px] tabular-nums"
                                >
                                  {item.quantity}
                                </motion.span>
                                <button
                                  type="button"
                                  onClick={() => onUpdateQty(item.key, 1)}
                                  aria-label="Increase quantity"
                                  className="w-7 h-7 inline-flex items-center justify-center text-on-surface cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                              <span className="font-body text-[14px] font-medium text-on-surface tabular-nums">
                                {item.unitPrice === null
                                  ? 'Price to confirm'
                                  : formatINR(item.unitPrice * item.quantity)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Expandable Interactive Monogram Placement Preview inside Bag Summary */}
                        <AnimatePresence initial={false}>
                          {isPreviewOpen && item.monogram && (
                            <motion.div
                              key="monogram-editor"
                              initial={
                                prefersReducedMotion
                                  ? { opacity: 0 }
                                  : { opacity: 0, height: 0 }
                              }
                              animate={
                                prefersReducedMotion
                                  ? { opacity: 1 }
                                  : { opacity: 1, height: 'auto' }
                              }
                              exit={
                                prefersReducedMotion
                                  ? { opacity: 0 }
                                  : { opacity: 0, height: 0 }
                              }
                              transition={{
                                duration: prefersReducedMotion ? 0.12 : 0.26,
                                ease: editorialEase,
                              }}
                              className="overflow-hidden"
                            >
                              <div className="border-t border-outline-variant/75 pt-3.5 flex flex-col gap-3.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-label text-[10px] font-semibold uppercase tracking-[1.2px] text-secondary">
                                    Monogram Placement Preview
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onUpdateItemMonogram(item.key, undefined);
                                      setExpandedMonogramKey(null);
                                    }}
                                    className="font-label text-[10px] font-semibold uppercase tracking-[0.9px] text-on-surface-variant hover:text-error transition-colors cursor-pointer"
                                  >
                                    Remove monogram
                                  </button>
                                </div>

                                <GarmentMonogramStage
                                  product={item.product}
                                  customCutoutUrl={customCutouts[item.product.id]}
                                  colourHex={itemColourHex}
                                  monogram={item.monogram}
                                  interactive
                                  compact
                                  onSelectPlacement={(placement) =>
                                    onUpdateItemMonogram(item.key, {
                                      ...item.monogram!,
                                      placement,
                                    })
                                  }
                                />

                                <MonogramControls
                                  category={item.product.category}
                                  value={item.monogram}
                                  onChange={(next) => onUpdateItemMonogram(item.key, next)}
                                  compact
                                />
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.div>
                    );
                  })
                )}
              </AnimatePresence>
            </div>
          )}
        </div>

        <AnimatePresence initial={false}>
          {items.length > 0 && !checkoutMode && !confirmedOrder && (
            <motion.div
              key="bag-footer"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
              transition={{
                duration: prefersReducedMotion ? 0.14 : 0.24,
                ease: editorialEase,
              }}
              className="border-t border-outline-variant pt-4 mt-6 flex flex-col gap-3"
            >
              <div className="flex items-baseline justify-between">
                <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant">
                  Subtotal · Complimentary Courier
                </span>
                <span className="font-headline text-[24px] font-semibold text-on-surface tabular-nums">
                  {formatINR(subtotal)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutMode(true)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-primary text-on-primary px-6 py-3.5 font-label text-[13px] font-semibold uppercase tracking-[0.8px] hover:bg-secondary transition-colors cursor-pointer"
              >
                <span>Proceed to Patron Checkout</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <div className="pt-1">{renderExportControls()}</div>
            </motion.div>
          )}
        </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
