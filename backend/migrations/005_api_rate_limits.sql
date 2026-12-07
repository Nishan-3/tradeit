BEGIN;

CREATE TABLE api_rate_limits (
  bucket_key text PRIMARY KEY,
  request_count integer NOT NULL CHECK (request_count > 0),
  expires_at timestamptz NOT NULL
);

CREATE INDEX api_rate_limits_expires_at_idx ON api_rate_limits (expires_at);

COMMIT;
