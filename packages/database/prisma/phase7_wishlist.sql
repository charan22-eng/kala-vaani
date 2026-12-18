-- Apply before deploying the Phase 7 API.
CREATE TABLE IF NOT EXISTS "wishlist_items" (
  "buyer_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "product_id" UUID NOT NULL REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("buyer_id", "product_id")
);
CREATE INDEX IF NOT EXISTS "wishlist_items_product_id_idx" ON "wishlist_items"("product_id");
ALTER TABLE "wishlist_items" ENABLE ROW LEVEL SECURITY;
