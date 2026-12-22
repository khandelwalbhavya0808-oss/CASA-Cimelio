/**
 * Migration 20261221000001: per-piece sizes, cloths and gallery, placeholder prices, and the
 * rule that an order must be a size / cloth / colour combination the piece really offers.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { asAnon, asService, asUser, createDb, createUser, type Db } from './harness';

const ADMIN_EMAIL = 'casacimelio@gmail.com';
const PIECE = 'espresso-knit-turtleneck';
let db: Db;
let adminId: string;
let patronId: string;

interface PublicPiece {
  id: string;
  status: string;
  price_paise: number | null;
  sizes: string[];
  gallery: unknown[];
  fabric_ids: string[];
  fabric_id: string;
}
const publicCatalog = async () => {
  const { rows } = await asAnon(db, (tx) => tx.query<{ c: { products: PublicPiece[]; fabrics: Record<string, unknown>[] } }>('select public.get_public_catalog() as c'));
  return rows[0].c;
};

const order = (over: Record<string, unknown> = {}) =>
  asService(db, async (tx) => {
    const line = {
      position: 1, bag_line_key: 'k', product_id: PIECE, fabric_id: 'merino-silk', colour: 'Navy', size: 'M', notes: '',
      monogram: null, quantity: 1, unit_base_paise: 950_000, unit_surcharge_paise: 90_000, unit_monogram_paise: 0, ...over,
    };
    const { rows } = await tx.query<{ r: { order_id: string; total_paise: number } }>(
      `select public.create_order($1, 'patron@example.com', $2, $3, 'Aarav Mehta', '+91 98200 00000', '14 Rope Walk Lane, Mumbai 400001', $4::jsonb) as r`,
      [patronId, crypto.randomUUID(), 'a'.repeat(64), JSON.stringify([line])]
    );
    return rows[0].r;
  });

const setFabrics = (ids: string[], as = { id: adminId, email: ADMIN_EMAIL }) =>
  asUser(db, as.id, as.email, (tx) => tx.query('select public.admin_set_product_fabrics($1, $2)', [PIECE, ids]));

beforeAll(async () => {
  db = await createDb();
  adminId = await createUser(db, ADMIN_EMAIL);
  patronId = await createUser(db, 'patron@example.com');
});

describe('catalogue after the migration', () => {
  it('prices every piece and cloth, and gives each piece its own sizes and cloths', async () => {
    const { products, fabrics } = await publicCatalog();
    expect(products.filter((p) => p.price_paise === null)).toEqual([]);
    expect(fabrics.filter((f) => f.surcharge_paise === null)).toEqual([]);
    for (const p of products) {
      expect(p.sizes).toEqual(['S', 'M', 'L', 'XL', 'Made-to-Measure']);
      expect(p.fabric_ids).toContain(p.fabric_id);
    }
    expect(products.find((p) => p.id === PIECE)?.fabric_ids).toEqual(['wool-silk-cashmere', 'merino-silk', 'extra-fine-merino']);
  });

  it('marks the prices as placeholders for the admin only', async () => {
    const raw = JSON.stringify(await publicCatalog());
    expect(raw).not.toContain('placeholder');
    const { rows } = await db.query<{ n: number }>('select count(*)::int as n from public.products where not price_is_placeholder');
    expect(rows[0].n).toBe(0);
  });

  it('accepts only sane galleries and sizes', async () => {
    const set = (column: string, value: string) => db.query(`update public.products set ${column} = ${value} where id = '${PIECE}'`);
    await expect(set('gallery', `'[{"url":"javascript:alert(1)","alt":"x"}]'`)).rejects.toThrow(/check/);
    await expect(set('gallery', `'[{"url":"https://x.co/a.webp"}]'`)).rejects.toThrow(/check/);
    await expect(set('gallery', `'{}'`)).rejects.toThrow(/check/);
    await expect(set('sizes', `array['XXL']`)).rejects.toThrow(/check/);
    await expect(set('sizes', `array[]::text[]`)).rejects.toThrow(/check/);
    await set('gallery', `'[{"url":"https://x.co/a.webp","alt":"Collar"}]'`);
  });
});

describe('ordering a combination', () => {
  it('snapshots base + surcharge and the chosen size, cloth and colour', async () => {
    const o = await order();
    expect(Number(o.total_paise)).toBe(1_040_000);
    const { rows } = await db.query('select size, fabric_name, colour, unit_base_paise, unit_surcharge_paise from public.order_items where order_id = $1', [o.order_id]);
    expect(rows[0]).toMatchObject({ size: 'M', fabric_name: 'Merino-Silk', colour: 'Navy', unit_base_paise: 950_000, unit_surcharge_paise: 90_000 });
  });

  it('refuses what the piece does not offer, and any price the browser changed', async () => {
    await expect(order({ fabric_id: null, unit_surcharge_paise: 0 })).rejects.toThrow(/product_unavailable/);
    await expect(order({ fabric_id: 'worsted-wool-flannel', colour: 'Charcoal', unit_surcharge_paise: 0 })).rejects.toThrow(/product_unavailable/);
    await expect(order({ colour: 'Burgundy' })).rejects.toThrow(/product_unavailable/); // comes in wool-silk-cashmere, not merino-silk
    await expect(order({ size: null })).rejects.toThrow(/product_unavailable/);
    await expect(order({ unit_surcharge_paise: 0 })).rejects.toThrow(/price_changed/);
    await db.query(`update public.products set sizes = array['S','L'] where id = $1`, [PIECE]);
    await expect(order()).rejects.toThrow(/product_unavailable/);
    await db.query(`update public.products set sizes = array['S','M','L','XL','Made-to-Measure'] where id = $1`, [PIECE]);
  });
});

describe('admin_set_product_fabrics', () => {
  it('replaces the set, always keeps the default cloth, and is audited', async () => {
    await setFabrics(['extra-fine-merino']);
    const piece = (await publicCatalog()).products.find((p) => p.id === PIECE);
    expect(piece?.fabric_ids).toEqual(['wool-silk-cashmere', 'extra-fine-merino']);
    await expect(order()).rejects.toThrow(/product_unavailable/);
    const { rows } = await db.query<{ actor_email: string }>(`select actor_email from public.audit_log where table_name = 'product_fabrics'`);
    expect(rows).toEqual([{ actor_email: ADMIN_EMAIL }]);
    await setFabrics(['merino-silk', 'extra-fine-merino']);
    await expect(order()).resolves.toBeTruthy();
  });

  it('is closed to patrons and visitors', async () => {
    await expect(setFabrics([], { id: patronId, email: 'patron@example.com' })).rejects.toThrow(/forbidden/);
    await expect(asAnon(db, (tx) => tx.query('select * from public.product_fabrics'))).rejects.toThrow(/permission denied/);
    const { rows } = await asUser(db, patronId, 'patron@example.com', (tx) => tx.query('select * from public.product_fabrics'));
    expect(rows).toEqual([]);
    await expect(
      asUser(db, patronId, 'patron@example.com', (tx) => tx.query(`insert into public.product_fabrics values ('${PIECE}', 'worsted-wool-flannel')`))
    ).rejects.toThrow(/permission denied/);
  });
});
