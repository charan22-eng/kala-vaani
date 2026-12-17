BEGIN;
-- CreateEnum
CREATE TYPE "ReviewState" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "TicketState" AS ENUM ('OPEN', 'ANSWERED', 'RESOLVED');

-- CreateTable
CREATE TABLE "seller_reviews" (
    "id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "active_seller_id" UUID,
    "full_name" TEXT NOT NULL,
    "business_name" TEXT,
    "statement" TEXT NOT NULL,
    "sample_id" UUID NOT NULL,
    "sample_title" TEXT NOT NULL,
    "sample_image" TEXT,
    "status" "ReviewState" NOT NULL DEFAULT 'PENDING',
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMP(3),
    "reviewer_id" UUID,
    "reason" TEXT,
    "revoked_by" UUID,
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "seller_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_tickets" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "order_id" UUID,
    "category" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "status" "TicketState" NOT NULL DEFAULT 'OPEN',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_messages" (
    "id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "staff" BOOLEAN NOT NULL,
    "body" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ticket_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "seller_reviews_active_seller_id_key" ON "seller_reviews"("active_seller_id");

-- CreateIndex
CREATE INDEX "seller_reviews_status_submitted_at_idx" ON "seller_reviews"("status", "submitted_at");

-- CreateIndex
CREATE INDEX "seller_reviews_seller_id_submitted_at_idx" ON "seller_reviews"("seller_id", "submitted_at");

-- CreateIndex
CREATE INDEX "support_tickets_owner_id_updated_at_idx" ON "support_tickets"("owner_id", "updated_at");

-- CreateIndex
CREATE INDEX "support_tickets_status_updated_at_idx" ON "support_tickets"("status", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_messages_ticket_id_revision_key" ON "ticket_messages"("ticket_id", "revision");

-- AddForeignKey
ALTER TABLE "seller_reviews" ADD CONSTRAINT "seller_reviews_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_messages" ADD CONSTRAINT "ticket_messages_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE seller_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE ticket_messages ENABLE ROW LEVEL SECURITY;
COMMIT;
