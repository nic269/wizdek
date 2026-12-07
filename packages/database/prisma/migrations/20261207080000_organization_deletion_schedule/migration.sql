-- AlterTable
ALTER TABLE "organization" ADD COLUMN "deletionScheduledFor" TIMESTAMP(3);

-- Finds organizations whose deletion is due.
CREATE INDEX "organization_deletionScheduledFor_idx" ON "organization"("deletionScheduledFor");
