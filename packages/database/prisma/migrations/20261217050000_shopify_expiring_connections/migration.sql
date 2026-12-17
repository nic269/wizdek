-- Existing app preferences and tokens are unchanged.
ALTER TABLE "shopify_app" ALTER COLUMN "tokenMode" SET DEFAULT 'EXPIRING';
ALTER TABLE "shopify_oauth_state"
  ADD COLUMN "appId" TEXT,
  ADD COLUMN "environment" "TargetEnvironment",
  ADD COLUMN "displayName" TEXT;
CREATE INDEX "shopify_token_refreshTokenExpiresAt_idx" ON "shopify_token"("refreshTokenExpiresAt");
