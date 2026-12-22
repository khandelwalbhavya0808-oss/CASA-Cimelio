/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Local development only; in production the Worker inlines these into the page. */
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
