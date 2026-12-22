/**
 * Runs the real Supabase migrations inside PGlite (Postgres compiled to WASM), with a
 * minimal stand-in for the parts of Supabase the schema depends on: the anon /
 * authenticated / service_role roles, auth.users, auth.uid() and auth.jwt().
 * No Docker, no network. Storage policies (0005) are skipped: storage is not emulated.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

const MIGRATIONS_DIR = join(import.meta.dirname, '..', '..', 'supabase', 'migrations');
const SKIP = new Set(['20261212000005_storage.sql']);

const SUPABASE_SHIM = `
create schema if not exists extensions;
create schema if not exists auth;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
grant usage on schema public, extensions, auth to anon, authenticated, service_role;
create table auth.users (
  id uuid primary key,
  email text,
  email_confirmed_at timestamptz,
  is_anonymous boolean not null default false,
  created_at timestamptz not null default now()
);
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid;
$$;
grant execute on function auth.jwt(), auth.uid() to anon, authenticated, service_role;
`;

export type Db = PGlite;

export async function createDb(): Promise<Db> {
  const db = await PGlite.create({ extensions: { pg_trgm } });
  await db.exec(SUPABASE_SHIM);
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql') && !SKIP.has(f)).sort();
  for (const file of files) {
    try {
      await db.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'));
    } catch (err) {
      throw new Error(`migration ${file} failed: ${(err as Error).message}`);
    }
  }
  await db.exec(`
    -- Test databases opt in to mock payments (production never sets this; see _guard_mock_payment).
    set app.allow_mock_payments = 'on';
    grant select, insert, update, delete on all tables in schema public to service_role;
    grant usage, select on all sequences in schema public to service_role;
  `);
  return db;
}

export async function createUser(db: Db, email: string, confirmed = true): Promise<string> {
  const id = crypto.randomUUID();
  await db.query(
    `insert into auth.users (id, email, email_confirmed_at) values ($1, $2, ${confirmed ? 'now()' : 'null'})`,
    [id, email]
  );
  return id;
}

type Role = 'anon' | 'authenticated' | 'service_role';

/** Run fn as a Supabase role with the given JWT claims, inside a transaction that is always rolled back unless keep=true. */
export async function as<T>(
  db: Db,
  role: Role,
  claims: Record<string, unknown> | null,
  fn: (tx: Pick<Db, 'query' | 'exec'>) => Promise<T>,
  keep = true
): Promise<T> {
  await db.exec('begin');
  try {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [claims ? JSON.stringify(claims) : '']);
    await db.exec(`set local role ${role}`);
    const out = await fn(db);
    await db.exec(keep ? 'commit' : 'rollback');
    return out;
  } catch (err) {
    await db.exec('rollback');
    throw err;
  }
}

export const asUser = <T>(db: Db, userId: string, email: string, fn: (tx: Pick<Db, 'query' | 'exec'>) => Promise<T>) =>
  as(db, 'authenticated', { sub: userId, email, role: 'authenticated' }, fn);
export const asAnon = <T>(db: Db, fn: (tx: Pick<Db, 'query' | 'exec'>) => Promise<T>) => as(db, 'anon', null, fn);
export const asService = <T>(db: Db, fn: (tx: Pick<Db, 'query' | 'exec'>) => Promise<T>) =>
  as(db, 'service_role', { role: 'service_role' }, fn);
