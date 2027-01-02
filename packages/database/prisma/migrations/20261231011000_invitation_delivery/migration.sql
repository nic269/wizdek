ALTER TABLE invitation
  ADD COLUMN "deliveryUntil" TIMESTAMP(3),
  ADD COLUMN "deliveryHash" TEXT,
  ADD COLUMN "roleNameSnapshot" TEXT;
