CREATE UNIQUE INDEX purchase_requests_pending_buyer_listing_idx
    ON purchase_requests (buyer_id, listing_id)
    WHERE status = 'PENDING';
