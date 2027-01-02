BEGIN;
-- Refuse to hide existing tenant-integrity violations. The exception includes
-- the row IDs an operator must repair before retrying this migration.
DO $$
DECLARE
    mismatched_membership_ids TEXT;
    mismatched_invitation_ids TEXT;
BEGIN
    SELECT string_agg(m."id", ', ' ORDER BY m."id")
    INTO mismatched_membership_ids
    FROM "membership" AS m
    JOIN "role" AS r ON r."id" = m."roleId"
    WHERE m."roleId" IS NOT NULL
      AND m."organizationId" <> r."organizationId";

    SELECT string_agg(i."id", ', ' ORDER BY i."id")
    INTO mismatched_invitation_ids
    FROM "invitation" AS i
    JOIN "role" AS r ON r."id" = i."roleId"
    WHERE i."roleId" IS NOT NULL
      AND i."organizationId" <> r."organizationId";

    IF mismatched_membership_ids IS NOT NULL
       OR mismatched_invitation_ids IS NOT NULL THEN
        RAISE EXCEPTION
            'Tenant-mismatched role references found. Membership IDs: %; Invitation IDs: %',
            COALESCE(mismatched_membership_ids, 'none'),
            COALESCE(mismatched_invitation_ids, 'none');
    END IF;
END $$;

ALTER TABLE "role"
ADD CONSTRAINT "role_organizationId_id_key"
UNIQUE ("organizationId", "id");

ALTER TABLE "membership"
DROP CONSTRAINT "membership_roleId_fkey",
ADD CONSTRAINT "membership_organizationId_roleId_fkey"
FOREIGN KEY ("organizationId", "roleId")
REFERENCES "role" ("organizationId", "id")
ON DELETE NO ACTION
ON UPDATE CASCADE;

ALTER TABLE "invitation"
DROP CONSTRAINT "invitation_roleId_fkey",
ADD CONSTRAINT "invitation_organizationId_roleId_fkey"
FOREIGN KEY ("organizationId", "roleId")
REFERENCES "role" ("organizationId", "id")
ON DELETE NO ACTION
ON UPDATE CASCADE;
-- Both Better Auth and admin-issued resets store the user ID as the value.
CREATE INDEX verification_password_reset_user_idx ON verification (value)
  WHERE identifier LIKE 'reset-password:%';

CREATE FUNCTION invalidate_previous_email_resets() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM verification WHERE value = NEW.id AND identifier LIKE 'reset-password:%';
  RETURN NEW;
END $$;

CREATE TRIGGER invalidate_previous_email_resets
  AFTER UPDATE OF email ON "user"
  FOR EACH ROW WHEN (OLD.email IS DISTINCT FROM NEW.email)
  EXECUTE FUNCTION invalidate_previous_email_resets();

CREATE INDEX "membership_organizationId_status_createdAt_id_idx" ON membership ("organizationId", status, "createdAt", id);
CREATE INDEX "api_rate_limit_windowStartedAt_key_idx" ON api_rate_limit ("windowStartedAt", key);
COMMIT;
