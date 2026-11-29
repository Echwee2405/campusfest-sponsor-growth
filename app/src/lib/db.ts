// One SQL interface, two engines:
//  - DATABASE_URL set (hosted, e.g. Supabase Postgres) -> postgres.js
//  - otherwise -> PGlite (Postgres compiled to WASM), persisted in ./.data/pglite.
//    No account, no native build, works the same on Windows / macOS / Linux.

import path from "node:path";

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
  engine: "postgres" | "pglite";
}

const SCHEMA = `
create table if not exists meta (key text primary key, value text not null);
create table if not exists workbook (id int primary key, name text not null, bytes bytea not null, uploaded_at timestamptz not null default now());
create table if not exists app_records (
  id serial primary key,
  kind text not null,
  payload jsonb not null,
  note text,
  created_at timestamptz not null default now()
);
create table if not exists tasks (
  id serial primary key,
  title text not null,
  detail text,
  owner text not null,
  due date not null,
  status text not null default 'open',
  priority text not null default 'medium',
  link_type text,
  link_id text,
  source text not null default 'manual',
  evidence text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists campaign_plan (
  sponsor_campaign_id text primary key,
  status text not null default 'active',
  owner_name text,
  budget_inr integer,
  notes text,
  updated_at timestamptz not null default now()
);
create table if not exists copilot_log (
  id serial primary key,
  at timestamptz not null default now(),
  day text not null,
  visitor text not null,
  question text not null,
  engine text not null,
  model text,
  steps integer not null default 0,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  est_cost_usd double precision,
  error text
);
create table if not exists experiment_obs (
  id serial primary key,
  bet_id text not null,
  observed_on date not null,
  value double precision not null,
  note text,
  created_at timestamptz not null default now()
);
create table if not exists audit (id serial primary key, at timestamptz not null default now(), action text not null, detail jsonb);
insert into meta (key, value) values ('version', '0') on conflict (key) do nothing;
`;

declare global {
  // eslint-disable-next-line no-var
  var __sponsorDb: Promise<Db> | undefined;
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { default: postgres } = await import("postgres");
    const sql = postgres(url, { max: 3, prepare: false, idle_timeout: 20, onnotice: () => {} });
    const db: Db = {
      engine: "postgres",
      query: async <T,>(q: string, p: unknown[] = []) => (await sql.unsafe(q, p as never[])) as unknown as T[],
      exec: async (q: string) => { await sql.unsafe(q); },
    };
    await db.exec(SCHEMA);
    return db;
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR ?? path.join(process.cwd(), ".data", "pglite");
  const pg = new PGlite(dir);
  const db: Db = {
    engine: "pglite",
    query: async <T,>(q: string, p: unknown[] = []) => (await pg.query(q, p)).rows as T[],
    exec: async (q: string) => { await pg.exec(q); },
  };
  await db.exec(SCHEMA);
  return db;
}

export function getDb(): Promise<Db> {
  if (!globalThis.__sponsorDb) globalThis.__sponsorDb = connect().catch((e) => { globalThis.__sponsorDb = undefined; throw e; });
  return globalThis.__sponsorDb;
}

export async function bumpVersion(db: Db, action: string, detail: unknown) {
  await db.query("update meta set value = (value::int + 1)::text where key = 'version'");
  await db.query("insert into audit (action, detail) values ($1, $2)", [action, JSON.stringify(detail)]);
}
