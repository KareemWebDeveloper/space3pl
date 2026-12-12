CREATE TABLE "ai_provider_consents" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "provider" TEXT NOT NULL,
  "policyVersion" INTEGER NOT NULL,
  "grantedById" TEXT NOT NULL,
  "grantedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedById" TEXT,
  "revokedAt" DATETIME,
  CONSTRAINT "ai_consent_revocation_check" CHECK (
    ("revokedById" IS NULL AND "revokedAt" IS NULL) OR
    ("revokedById" IS NOT NULL AND "revokedAt" IS NOT NULL)
  ),
  CONSTRAINT "ai_consent_granted_by_fkey" FOREIGN KEY ("grantedById") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ai_consent_revoked_by_fkey" FOREIGN KEY ("revokedById") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ai_provider_consents_grantedById_idx" ON "ai_provider_consents" ("grantedById");
CREATE INDEX "ai_provider_consents_revokedById_idx" ON "ai_provider_consents" ("revokedById");
CREATE UNIQUE INDEX "one_active_ai_provider_consent" ON "ai_provider_consents" ("provider") WHERE "revokedAt" IS NULL;
