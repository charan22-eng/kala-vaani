-- Existing wishlist items remain opted out.
ALTER TABLE "wishlist_items"
  ADD COLUMN IF NOT EXISTS "alert_price" DECIMAL(10,2),
  ADD COLUMN IF NOT EXISTS "watch_restock" BOOLEAN NOT NULL DEFAULT FALSE;
