CREATE UNIQUE INDEX "one_active_order_fulfillment_workflow"
ON "workflows" ("orderId", "type")
WHERE "type" = 'ORDER_FULFILLMENT'
  AND "status" IN ('PENDING', 'RUNNING', 'PAUSED', 'WAITING_FOR_APPROVAL', 'AWAITING_APPROVAL');
