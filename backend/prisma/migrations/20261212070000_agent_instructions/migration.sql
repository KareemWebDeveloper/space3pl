ALTER TABLE "agents" ADD COLUMN "instruction" TEXT;
ALTER TABLE "agents" ADD COLUMN "instructionVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "workflows" ADD COLUMN "agentInstructions" JSONB;

CREATE TABLE "agent_instruction_revisions" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "agentId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "instruction" TEXT NOT NULL,
  "changedById" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agent_instruction_revisions_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "agents" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "agent_instruction_revisions_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "agent_instruction_revisions_agentId_version_key" ON "agent_instruction_revisions"("agentId", "version");
CREATE INDEX "agent_instruction_revisions_changedById_idx" ON "agent_instruction_revisions"("changedById");
