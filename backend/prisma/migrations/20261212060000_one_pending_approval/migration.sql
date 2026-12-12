CREATE UNIQUE INDEX "one_pending_approval_per_workflow"
ON "approvals" ("workflowId")
WHERE "status" = 'PENDING';
