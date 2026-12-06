BEGIN;

ALTER TABLE listings
  DROP CONSTRAINT listings_status_check,
  ADD CONSTRAINT listings_status_check
    CHECK (status IN ('ACTIVE', 'RESERVED', 'COMPLETED', 'REMOVED', 'SOLD'));

-- A participant can confirm before issuing their own challenge. Redemption of
-- their challenge by the peer is separate from confirmation by the participant.
ALTER TABLE exchange_confirmations
  ALTER COLUMN challenge_hash DROP NOT NULL,
  ALTER COLUMN expires_at DROP NOT NULL,
  ADD COLUMN challenge_used_at timestamptz,
  ADD CONSTRAINT exchange_confirmations_challenge_fields_check
    CHECK (
      (challenge_hash IS NULL AND expires_at IS NULL AND challenge_used_at IS NULL)
      OR (challenge_hash IS NOT NULL AND expires_at IS NOT NULL)
    );

COMMIT;
