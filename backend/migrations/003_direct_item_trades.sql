BEGIN;

ALTER TABLE listings
  DROP CONSTRAINT listings_status_check,
  ADD CONSTRAINT listings_status_check
    CHECK (status IN ('ACTIVE', 'RESERVED', 'COMPLETED', 'REMOVED', 'SOLD', 'TRADED'));

-- Find pending offers affected by reservations without scanning every offer item.
CREATE INDEX idx_trade_offer_items_listing ON trade_offer_items (listing_id, offer_id);

COMMIT;
