// Database factory.
//
// Pick the provider with DATABASE_PROVIDER in .env.local:
//
//   DATABASE_PROVIDER=supabase   # Supabase (default for testing)
//   DATABASE_PROVIDER=postgres   # Raw PostgreSQL
//   DATABASE_PROVIDER=memory     # In-memory (client-only, no backend)
//
// The rest of the app imports `db` from here and never references a
// provider directly, so switching databases is a one-line env change.

import { MemoryDatabaseAdapter } from "./memory";
import type { DatabaseAdapter } from "./types";

let singleton: DatabaseAdapter | null = null;
let initializing: Promise<DatabaseAdapter> | null = null;

export async function createDatabase(): Promise<DatabaseAdapter> {
  if (singleton) return singleton;
  if (initializing) return initializing;

  initializing = (async () => {
    const provider =
      (typeof process !== "undefined" &&
        (process.env as Record<string, string | undefined>)["DATABASE_PROVIDER"]) ||
      "memory";

    switch (provider) {
      case "supabase":
        singleton = await createSupabaseDatabase();
        break;
      case "postgres":
        singleton = await createPostgresDatabase();
        break;
      case "memory":
      default:
        singleton = new MemoryDatabaseAdapter();
        break;
    }
    return singleton;
  })();

  return initializing;
}

// Lazily loaded so the package doesn't hard-require @supabase/supabase-js
// or pg unless that provider is selected.
async function createSupabaseDatabase(): Promise<DatabaseAdapter> {
  const mod = await import("./supabase");
  return new mod.SupabaseDatabaseAdapter();
}

async function createPostgresDatabase(): Promise<DatabaseAdapter> {
  const mod = await import("./postgres");
  return new mod.PostgresDatabaseAdapter();
}

// Convenience default export (factory result). Call createDatabase() first.
// For client components that need the db synchronously, use the memory
// adapter directly or initialize in a server action / route handler.
export const dbPromise = createDatabase();

export async function getDb(): Promise<DatabaseAdapter> {
  return dbPromise;
}

// Re-export types for consumers.
export type {
  Document,
  Page,
  GuestIdentity,
  QuotaBalance,
  QuotaLedgerEntry,
  ScanConsumeResult,
  DocumentKind,
} from "./types";
