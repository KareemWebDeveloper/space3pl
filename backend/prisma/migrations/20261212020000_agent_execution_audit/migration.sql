CREATE TABLE "agent_execution_attempts" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "stepId" TEXT NOT NULL,
  "agentId" TEXT NOT NULL,
  "attemptNumber" INTEGER NOT NULL,
  "status" TEXT NOT NULL,
  "inputTokens" INTEGER,
  "outputTokens" INTEGER,
  "errorCode" TEXT,
  "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" DATETIME,
  CONSTRAINT "agent_attempt_number_check" CHECK ("attemptNumber" > 0),
  CONSTRAINT "agent_attempt_status_check" CHECK ("status" IN ('RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED')),
  CONSTRAINT "agent_attempt_input_tokens_check" CHECK ("inputTokens" IS NULL OR "inputTokens" >= 0),
  CONSTRAINT "agent_attempt_output_tokens_check" CHECK ("outputTokens" IS NULL OR "outputTokens" >= 0),
  CONSTRAINT "agent_execution_attempts_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "workflow_steps" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "agent_execution_attempts_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "agents" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "agent_execution_attempts_stepId_attemptNumber_key" ON "agent_execution_attempts" ("stepId", "attemptNumber");
CREATE INDEX "agent_execution_attempts_agentId_idx" ON "agent_execution_attempts" ("agentId");
CREATE UNIQUE INDEX "one_running_agent_attempt_per_step" ON "agent_execution_attempts" ("stepId") WHERE "status" = 'RUNNING';

CREATE TABLE "tool_executions" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "attemptId" TEXT NOT NULL,
  "callId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "errorCode" TEXT,
  "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" DATETIME,
  CONSTRAINT "tool_execution_status_check" CHECK ("status" IN ('RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED')),
  CONSTRAINT "tool_executions_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "agent_execution_attempts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "tool_executions_attemptId_callId_key" ON "tool_executions" ("attemptId", "callId");
