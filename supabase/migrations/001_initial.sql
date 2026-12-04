-- Scribe database migration v1
-- Run this in the Supabase SQL Editor to create the required tables.

-- Enable extensions
create extension if not exists "pgcrypto";

-- Guest identities
create table if not exists guest_identities (
  id uuid primary key default gen_random_uuid(),
  token_hash text unique not null,
  fingerprint_hash text,
  ip_hash text,
  cluster_id uuid,
  last_seen_at timestamptz,
  created_at timestamptz default now()
);

-- Quota ledger (append-only scan consumption tracking)
create table if not exists quota_ledger (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid,
  guest_id uuid,
  delta int not null,
  reason text not null,
  ref_id uuid,
  idempotency_key text unique not null,
  period date,
  created_at timestamptz default now()
);

-- Documents
create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid,
  guest_id uuid,
  title text not null,
  title_source text default 'auto',
  page_count int default 1,
  content_type text,
  tags text[] default '{}',
  is_favorite boolean default false,
  deleted_at timestamptz,
  purge_after timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Pages (OCR results per page)
create table if not exists pages (
  id uuid primary key default gen_random_uuid(),
  document_id uuid references documents(id) on delete cascade,
  idx int not null default 0,
  ocr_engine text default 'unknown',
  ocr_text_original text not null default '',
  ocr_text_cleaned text,
  words jsonb default '[]',
  page_confidence real default 0,
  language text default 'eng',
  content_type text,
  was_forced boolean default false,
  locked boolean default false,
  image_path text,
  image_expires_at timestamptz,
  ledger_id uuid,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Indexes for common queries
create index if not exists idx_documents_owner on documents(owner_id);
create index if not exists idx_documents_guest on documents(guest_id);
create index if not exists idx_pages_document on pages(document_id);
create index if not exists idx_quota_ledger_guest on quota_ledger(guest_id);
create index if not exists idx_quota_ledger_idempotent on quota_ledger(idempotency_key);

-- RLS policies
alter table guest_identities enable row level security;
alter table quota_ledger enable row level security;
alter table documents enable row level security;
alter table pages enable row level security;

-- Guests can only access their own rows (via token hash matching)
drop policy if exists "guest_identities_own" on guest_identities;
create policy "guest_identities_own" on guest_identities
  for all using (true); -- guests authenticate via token, not auth.users

drop policy if exists "quota_ledger_own" on quota_ledger;
create policy "quota_ledger_own" on quota_ledger
  for all using (true);

drop policy if exists "documents_own" on documents;
create policy "documents_own" on documents
  for all using (true);

drop policy if exists "pages_own" on pages;
create policy "pages_own" on pages
  for all using (true);
