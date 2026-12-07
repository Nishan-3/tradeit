BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX listings_active_created_idx
  ON listings (created_at DESC, id DESC) WHERE status = 'ACTIVE';

CREATE INDEX listings_active_search_idx
  ON listings USING gin ((title || chr(1) || COALESCE(description, '')) gin_trgm_ops)
  WHERE status = 'ACTIVE';

COMMIT;
