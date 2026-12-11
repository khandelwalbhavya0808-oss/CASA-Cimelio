import { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import type { RouteId } from '../data/catalog';

export function PhilosophyView({ onNavigate }: { onNavigate: (route: RouteId) => void }) {
  const pillars = [
    {
      index: '01.',
      title: 'Cut for a Single Patron',
      body: 'No garment at Casa Cimelio exists on a warehouse rack. Patterns are drafted and cloth is cut only once an order is placed, ensuring zero deadstock and deliberate drape.',
    },
    {
      index: '02.',
      title: 'Natural Fibres Only',
      body: 'We mill strictly in pure flax linen, extra-long-staple cotton poplin, double-knit combed cotton, and tropical wool-silk. Every yarn breathes effortlessly in Indian climates.',
    },
    {
      index: '03.',
      title: 'Finished to the Last Stitch',
      body: 'Single-needle 18-stitches-per-inch French seams, Australian mother-of-pearl buttons, and hand-guided placket embroidery give each silhouette quiet longevity.',
    },
  ];

  return (
    <section id="main" className="w-full max-w-[1440px] mx-auto px-4 lg:px-12 py-12 lg:py-20 flex flex-col gap-12">
      <div className="max-w-3xl flex flex-col gap-4">
        <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
          Our Philosophy · Casa Cimelio
        </span>
        <h1 className="font-display text-[36px] leading-[42px] lg:text-[64px] lg:leading-[68px] tracking-[-1px] font-medium text-on-surface text-balance">
          Quiet architecture in cloth and thread.
        </h1>
        <p className="font-body text-[15px] lg:text-[17px] leading-[26px] text-on-surface-variant text-pretty">
          Born in India with a reverence for European tailoring proportions, Casa Cimelio rejects seasonal excess in favour of enduring, made-to-order garments.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-outline-variant pt-10">
        {pillars.map((pillar) => (
          <article
            key={pillar.index}
            className="rounded-md border border-outline-variant bg-surface-container-low p-6 lg:p-8 flex flex-col gap-3"
          >
            <span className="font-display italic text-[28px] text-secondary">{pillar.index}</span>
            <h2 className="font-headline text-[22px] font-semibold text-on-surface">
              {pillar.title}
            </h2>
            <p className="font-body text-[14px] leading-[22px] text-on-surface-variant">
              {pillar.body}
            </p>
          </article>
        ))}
      </div>

      <div className="flex flex-wrap gap-4">
        <button
          type="button"
          onClick={() => onNavigate('collection')}
          className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-3.5 font-label text-[13px] font-semibold uppercase tracking-[0.8px] hover:bg-secondary transition-colors cursor-pointer"
        >
          <span>Explore The Collection</span>
          <ArrowRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('fabrics')}
          className="inline-flex items-center gap-2 rounded-full border border-outline-variant bg-surface-container-low text-on-surface px-6 py-3.5 font-label text-[13px] font-semibold uppercase tracking-[0.8px] hover:border-primary transition-colors cursor-pointer"
        >
          <span>Inspect The Cloth Library</span>
        </button>
      </div>
    </section>
  );
}

export function ConsultationView() {
  const [mode, setMode] = useState<'virtual' | 'atelier'>('atelier');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [date, setDate] = useState('');
  const [interest, setInterest] = useState('Shirts & Tailored Trousers');
  const [notes, setNotes] = useState('');
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittedRef(`AT-${Math.floor(410 + Math.random() * 580)}`);
  };

  return (
    <section id="main" className="w-full max-w-[1440px] mx-auto px-4 lg:px-12 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
      <div className="lg:col-span-5 flex flex-col gap-4">
        <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
          Private Fitting &amp; Measurements
        </span>
        <h1 className="font-display text-[36px] leading-[42px] lg:text-[56px] lg:leading-[62px] tracking-[-1px] font-medium text-on-surface text-balance">
          Design Consultation
        </h1>
        <p className="font-body text-[15px] leading-[24px] text-on-surface-variant text-pretty">
          Meet our head pattern cutter in person at our Mumbai studio or schedule a guided video measurement session with fabric swatches shipped to your home.
        </p>

        <div className="border-t border-outline-variant pt-5 mt-2 flex flex-col gap-3 text-[14px] text-on-surface-variant">
          <div>
            <span className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
              Atelier Hours
            </span>
            <span>Tuesday – Sunday · 11:00 to 19:30 IST</span>
          </div>
          <div>
            <span className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
              Location
            </span>
            <span>Kala Ghoda, Fort, Mumbai · Private Appointments Only</span>
          </div>
        </div>
      </div>

      <div className="lg:col-span-7 rounded-md border border-outline-variant bg-surface-container-low p-6 lg:p-8">
        {submittedRef ? (
          <div className="flex flex-col gap-4 py-6">
            <div className="inline-flex items-center gap-2 text-secondary">
              <Check className="w-5 h-5" />
              <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px]">
                Appointment Requested · Ref #{submittedRef}
              </span>
            </div>
            <h2 className="font-display text-[32px] leading-[38px] font-medium text-on-surface">
              We look forward to welcoming you, {name}.
            </h2>
            <p className="font-body text-[14px] leading-[22px] text-on-surface-variant">
              A confirmation dossier for your {mode === 'atelier' ? 'Mumbai Atelier fitting' : 'Virtual Measurement session'} ({interest}) has been dispatched to {email}.
            </p>
            <button
              type="button"
              onClick={() => setSubmittedRef(null)}
              className="w-fit rounded-full border border-outline-variant px-5 py-2.5 font-label text-[11px] font-semibold uppercase tracking-[1px] text-on-surface hover:border-primary cursor-pointer"
            >
              Schedule another appointment
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <div>
              <span className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant pb-2">
                Consultation Format
              </span>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setMode('atelier')}
                  className={`py-3 px-4 rounded-md border font-label text-[11px] font-semibold uppercase tracking-[1px] cursor-pointer transition-colors ${
                    mode === 'atelier'
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface border-outline-variant text-on-surface hover:border-primary'
                  }`}
                >
                  Mumbai Atelier Fitting
                </button>
                <button
                  type="button"
                  onClick={() => setMode('virtual')}
                  className={`py-3 px-4 rounded-md border font-label text-[11px] font-semibold uppercase tracking-[1px] cursor-pointer transition-colors ${
                    mode === 'virtual'
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface border-outline-variant text-on-surface hover:border-primary'
                  }`}
                >
                  Virtual &amp; Swatch Dispatch
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant pb-1.5">
                  Patron Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Mehta"
                  className="w-full rounded-md border border-outline-variant bg-surface px-3.5 py-2.5 text-[14px]"
                />
              </div>
              <div>
                <label className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant pb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="patron@example.com"
                  className="w-full rounded-md border border-outline-variant bg-surface px-3.5 py-2.5 text-[14px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant pb-1.5">
                  Preferred Date
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-md border border-outline-variant bg-surface px-3.5 py-2.5 text-[14px]"
                />
              </div>
              <div>
                <label className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant pb-1.5">
                  Silhouettes of Interest
                </label>
                <select
                  value={interest}
                  onChange={(e) => setInterest(e.target.value)}
                  className="w-full rounded-md border border-outline-variant bg-surface px-3.5 py-2.5 text-[14px]"
                >
                  <option>Shirts &amp; Tailored Trousers</option>
                  <option>Complete Warm-Weather Wardrobe</option>
                  <option>Ceremonial &amp; Evening Linen</option>
                  <option>Custom Pattern Drafting</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant pb-1.5">
                Fabric or Fit Notes
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Share preferred drape, climate, or upcoming occasion..."
                className="w-full rounded-md border border-outline-variant bg-surface px-3.5 py-2.5 text-[14px]"
              />
            </div>

            <button
              type="submit"
              className="w-full sm:w-fit inline-flex items-center justify-center gap-2 rounded-full bg-primary text-on-primary px-7 py-3.5 font-label text-[13px] font-semibold uppercase tracking-[0.8px] hover:bg-secondary transition-colors cursor-pointer"
            >
              <span>Request Consultation</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

const INFO_CONTENT: Record<
  Exclude<RouteId, 'home' | 'collection' | 'fabrics' | 'philosophy' | 'consultation' | 'admin'>,
  { kicker: string; title: string; summary: string; paragraphs: string[] }
> = {
  'size-guide': {
    kicker: 'Pattern Proportions',
    title: 'Size Guide & Measurements',
    summary:
      'Every Casa Cimelio silhouette can be ordered to standard atelier blocks or tailored to your exact measurements at no extra charge.',
    paragraphs: [
      'Shirts & Tees are measured flat across the chest 2.5 cm below the armhole. For a relaxed summer drape in Flax Linen, choose your true chest size.',
      'Trousers feature a generous 5 cm internal seam allowance at the waist and cuff for future adjustments.',
    ],
  },
  'client-services': {
    kicker: 'Patron Care',
    title: 'Client Services',
    summary:
      'Complimentary post-delivery alterations, mother-of-pearl button replacement, and seasonal pressing across India.',
    paragraphs: [
      'Every garment arrives with a spare set of horn or mother-of-pearl buttons and a cotton garment bag.',
      'Should a sleeve length or trouser hem need refinement after delivery, our courier collects and returns the piece within 5 business days.',
    ],
  },
  contact: {
    kicker: 'The Atelier',
    title: 'Contact Casa Cimelio',
    summary: 'Reach our pattern room and client concierge Tuesday through Sunday.',
    paragraphs: [
      'Mumbai Atelier: 14 Rope Walk Lane, Kala Ghoda, Fort, Mumbai 400001.',
      'Concierge Desk: atelier@casacimelio.in · +91 22 4890 3114.',
    ],
  },
  releases: {
    kicker: 'Seasonal Drops',
    title: 'New Releases',
    summary:
      'Limited cloth lots released as individual bolts arrive from Indian and European heritage mills.',
    paragraphs: [
      'Currently on the cutting table: Vine Placket Shirt in Undyed Ivory Flax and Colonnade Pleated Trouser in Tropical Wool-Silk.',
      'Umber Brown Flax Linen for the Terrace Easy Pant is currently being woven and returns next month.',
    ],
  },
  craftsmanship: {
    kicker: 'The Details',
    title: 'Atelier Craftsmanship',
    summary: 'Eighteen stitches per inch, French-seamed interiors, and zero fusible shortcuts.',
    paragraphs: [
      'Shirt collars are constructed with floating soft-canvas interlining so they roll naturally rather than creasing flat.',
      'Trouser waistbands use split-curtain construction for clean posture balance and easy future letting out.',
    ],
  },
  journal: {
    kicker: 'Field Notes',
    title: 'The Casa Cimelio Journal',
    summary: 'Essays on breathable natural textiles, monsoon tailoring, and quiet dressing.',
    paragraphs: [
      'Note 01 — Why 185 GSM open-slub flax softens after its third wash and holds architectural structure in humid coastal cities.',
      'Note 02 — The return of the deep forward pleat: balancing high-waisted wool-silk trousers with relaxed camp-collar shirts.',
    ],
  },
  terms: {
    kicker: 'House Policy',
    title: 'Terms & Conditions',
    summary: 'Made-to-order commissions are cut individually upon confirmation.',
    paragraphs: [
      'Production begins within 24 hours of order placement. Specification changes may be requested prior to cutting.',
      'All prices are inclusive of applicable GST and complimentary insured delivery within India.',
    ],
  },
  privacy: {
    kicker: 'Patron Discretion',
    title: 'Privacy Policy',
    summary: 'Your personal measurement profile and order archive remain strictly confidential.',
    paragraphs: [
      'Measurement records are stored solely to draft future Casa Cimelio garments and are never shared with third-party marketers.',
    ],
  },
  shipping: {
    kicker: 'Dispatch & Care',
    title: 'Shipping, Cancellation & Refunds',
    summary: '10 to 18 atelier days from pattern cutting to insured doorstep delivery.',
    paragraphs: [
      'Orders may be cancelled within 24 hours of placement before cloth is cut. Standard-sized pieces may be exchanged or altered within 14 days of receipt.',
    ],
  },
};

export function InfoPageView({
  route,
  onNavigate,
}: {
  route: Exclude<RouteId, 'home' | 'collection' | 'fabrics' | 'philosophy' | 'consultation' | 'admin'>;
  onNavigate: (route: RouteId) => void;
}) {
  const content = INFO_CONTENT[route];

  return (
    <section id="main" className="w-full max-w-[1440px] mx-auto px-4 lg:px-12 py-12 lg:py-20 flex flex-col gap-8">
      <div className="max-w-2xl flex flex-col gap-3">
        <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
          {content.kicker}
        </span>
        <h1 className="font-display text-[36px] leading-[42px] lg:text-[56px] lg:leading-[62px] tracking-[-1px] font-medium text-on-surface">
          {content.title}
        </h1>
        <p className="font-body text-[16px] leading-[26px] text-on-surface-variant">
          {content.summary}
        </p>
      </div>

      {route === 'size-guide' && (
        <div className="overflow-x-auto rounded-md border border-outline-variant bg-surface-container-low max-w-3xl">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-variant font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-secondary">
                <th className="py-3.5 px-4">Size</th>
                <th className="py-3.5 px-4">Chest (in)</th>
                <th className="py-3.5 px-4">Shoulder (in)</th>
                <th className="py-3.5 px-4">Trouser Waist (in)</th>
                <th className="py-3.5 px-4">Inseam (in)</th>
              </tr>
            </thead>
            <tbody className="font-body text-[14px] text-on-surface tabular-nums divide-y divide-outline-variant/60">
              <tr>
                <td className="py-3 px-4 font-semibold">S (38)</td>
                <td className="py-3 px-4">38–39</td>
                <td className="py-3 px-4">17.5</td>
                <td className="py-3 px-4">30</td>
                <td className="py-3 px-4">30.5</td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold">M (40)</td>
                <td className="py-3 px-4">40–41</td>
                <td className="py-3 px-4">18.25</td>
                <td className="py-3 px-4">32</td>
                <td className="py-3 px-4">31.0</td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold">L (42)</td>
                <td className="py-3 px-4">42–43</td>
                <td className="py-3 px-4">19.0</td>
                <td className="py-3 px-4">34</td>
                <td className="py-3 px-4">31.5</td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold">XL (44)</td>
                <td className="py-3 px-4">44–45</td>
                <td className="py-3 px-4">19.75</td>
                <td className="py-3 px-4">36</td>
                <td className="py-3 px-4">32.0</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <div className="max-w-2xl flex flex-col gap-4 border-t border-outline-variant pt-6">
        {content.paragraphs.map((p) => (
          <p key={p} className="font-body text-[15px] leading-[24px] text-on-surface">
            {p}
          </p>
        ))}
      </div>

      <div className="flex flex-wrap gap-3 pt-2">
        <button
          type="button"
          onClick={() => onNavigate('collection')}
          className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-3 font-label text-[12px] font-semibold uppercase tracking-[1px] hover:bg-secondary cursor-pointer"
        >
          <span>Return to Collection</span>
          <ArrowRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('consultation')}
          className="inline-flex items-center gap-2 rounded-full border border-outline-variant bg-surface-container-low text-on-surface px-6 py-3 font-label text-[12px] font-semibold uppercase tracking-[1px] hover:border-primary cursor-pointer"
        >
          <span>Book Design Consultation</span>
        </button>
      </div>
    </section>
  );
}
