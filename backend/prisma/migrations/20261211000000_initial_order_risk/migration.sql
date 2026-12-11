-- CreateTable
CREATE TABLE "customers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "products" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "warehouses" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "warehouse_inventory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "warehouseId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantityOnHand" INTEGER NOT NULL,
    "reservedQuantity" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "inventory_quantities_check" CHECK ("quantityOnHand" >= 0 AND "reservedQuantity" >= 0 AND "reservedQuantity" <= "quantityOnHand"),
    CONSTRAINT "warehouse_inventory_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "warehouse_inventory_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "orders" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "customerId" TEXT NOT NULL,
    "primaryWarehouseId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "destinationZone" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "placedAt" DATETIME NOT NULL,
    "promisedDeliveryAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "orders_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "orders_primaryWarehouseId_fkey" FOREIGN KEY ("primaryWarehouseId") REFERENCES "warehouses" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPriceCents" INTEGER NOT NULL,
    CONSTRAINT "order_item_values_check" CHECK ("quantity" > 0 AND "unitPriceCents" >= 0),
    CONSTRAINT "order_items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "order_items_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "transfer_routes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "originWarehouseId" TEXT NOT NULL,
    "destinationWarehouseId" TEXT NOT NULL,
    "durationHours" INTEGER NOT NULL,
    "costCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    CONSTRAINT "transfer_route_values_check" CHECK ("durationHours" > 0 AND "costCents" >= 0 AND "originWarehouseId" <> "destinationWarehouseId"),
    CONSTRAINT "transfer_routes_originWarehouseId_fkey" FOREIGN KEY ("originWarehouseId") REFERENCES "warehouses" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "transfer_routes_destinationWarehouseId_fkey" FOREIGN KEY ("destinationWarehouseId") REFERENCES "warehouses" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "shipping_options" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "warehouseId" TEXT NOT NULL,
    "destinationZone" TEXT NOT NULL,
    "serviceName" TEXT NOT NULL,
    "durationHours" INTEGER NOT NULL,
    "costCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    CONSTRAINT "shipping_option_values_check" CHECK ("durationHours" > 0 AND "costCents" >= 0),
    CONSTRAINT "shipping_options_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "agents" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "configuration" JSONB,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "workflows" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "currentStep" TEXT,
    "orderId" TEXT NOT NULL,
    "context" JSONB,
    "startedAt" DATETIME,
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "workflows_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "workflow_steps" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workflowId" TEXT NOT NULL,
    "agentId" TEXT,
    "stepKey" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "input" JSONB,
    "output" JSONB,
    "error" TEXT,
    "startedAt" DATETIME,
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "workflow_steps_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "workflows" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "workflow_steps_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "agents" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "agent_tasks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workflowId" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "result" JSONB,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    CONSTRAINT "agent_tasks_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "workflows" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "agent_tasks_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "agents" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "activity_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workflowId" TEXT NOT NULL,
    "agentId" TEXT,
    "taskId" TEXT,
    "eventType" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "activity_events_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "workflows" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "activity_events_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "agents" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "activity_events_taskId_workflowId_fkey" FOREIGN KEY ("taskId", "workflowId") REFERENCES "agent_tasks" ("id", "workflowId") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "approvals" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workflowId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "proposedActions" JSONB NOT NULL,
    "proposalHash" TEXT NOT NULL,
    "decisionNote" TEXT,
    "decidedBy" TEXT,
    "decidedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "approvals_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "workflows" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "workflow_actions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workflowId" TEXT NOT NULL,
    "approvalId" TEXT,
    "actionKey" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "parameters" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "result" JSONB,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    CONSTRAINT "workflow_actions_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "workflows" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "workflow_actions_approvalId_workflowId_fkey" FOREIGN KEY ("approvalId", "workflowId") REFERENCES "approvals" ("id", "workflowId") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "stock_reservations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actionId" TEXT NOT NULL,
    "inventoryId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "reservation_quantity_check" CHECK ("quantity" > 0),
    CONSTRAINT "stock_reservations_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "workflow_actions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "stock_reservations_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "warehouse_inventory" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "stock_transfers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actionId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "originWarehouseId" TEXT NOT NULL,
    "destinationWarehouseId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "costCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_transfer_values_check" CHECK ("quantity" > 0 AND "costCents" >= 0 AND "originWarehouseId" <> "destinationWarehouseId"),
    CONSTRAINT "stock_transfers_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "workflow_actions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "stock_transfers_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "stock_transfers_originWarehouseId_fkey" FOREIGN KEY ("originWarehouseId") REFERENCES "warehouses" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "stock_transfers_destinationWarehouseId_fkey" FOREIGN KEY ("destinationWarehouseId") REFERENCES "warehouses" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "customer_notifications" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actionId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" DATETIME,
    CONSTRAINT "customer_notifications_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "workflow_actions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "customer_notifications_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "customers_email_key" ON "customers"("email");

-- CreateIndex
CREATE UNIQUE INDEX "products_sku_key" ON "products"("sku");

-- CreateIndex
CREATE INDEX "warehouse_inventory_productId_idx" ON "warehouse_inventory"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_inventory_warehouseId_productId_key" ON "warehouse_inventory"("warehouseId", "productId");

-- CreateIndex
CREATE INDEX "orders_customerId_idx" ON "orders"("customerId");

-- CreateIndex
CREATE INDEX "orders_primaryWarehouseId_idx" ON "orders"("primaryWarehouseId");

-- CreateIndex
CREATE INDEX "order_items_productId_idx" ON "order_items"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "order_items_orderId_productId_key" ON "order_items"("orderId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "transfer_routes_originWarehouseId_destinationWarehouseId_key" ON "transfer_routes"("originWarehouseId", "destinationWarehouseId");

-- CreateIndex
CREATE UNIQUE INDEX "shipping_options_warehouseId_destinationZone_serviceName_key" ON "shipping_options"("warehouseId", "destinationZone", "serviceName");

-- CreateIndex
CREATE UNIQUE INDEX "agents_name_key" ON "agents"("name");

-- CreateIndex
CREATE INDEX "workflows_orderId_idx" ON "workflows"("orderId");

-- CreateIndex
CREATE INDEX "workflows_status_createdAt_idx" ON "workflows"("status", "createdAt");

-- CreateIndex
CREATE INDEX "workflow_steps_agentId_idx" ON "workflow_steps"("agentId");

-- CreateIndex
CREATE UNIQUE INDEX "workflow_steps_workflowId_stepKey_key" ON "workflow_steps"("workflowId", "stepKey");

-- CreateIndex
CREATE INDEX "agent_tasks_workflowId_idx" ON "agent_tasks"("workflowId");

-- CreateIndex
CREATE INDEX "agent_tasks_agentId_status_idx" ON "agent_tasks"("agentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "agent_tasks_id_workflowId_key" ON "agent_tasks"("id", "workflowId");

-- CreateIndex
CREATE INDEX "activity_events_workflowId_createdAt_id_idx" ON "activity_events"("workflowId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "activity_events_agentId_idx" ON "activity_events"("agentId");

-- CreateIndex
CREATE INDEX "activity_events_taskId_idx" ON "activity_events"("taskId");

-- CreateIndex
CREATE INDEX "approvals_workflowId_status_idx" ON "approvals"("workflowId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "approvals_id_workflowId_key" ON "approvals"("id", "workflowId");

-- CreateIndex
CREATE INDEX "workflow_actions_approvalId_idx" ON "workflow_actions"("approvalId");

-- CreateIndex
CREATE UNIQUE INDEX "workflow_actions_workflowId_actionKey_key" ON "workflow_actions"("workflowId", "actionKey");

-- CreateIndex
CREATE UNIQUE INDEX "stock_reservations_actionId_key" ON "stock_reservations"("actionId");

-- CreateIndex
CREATE INDEX "stock_reservations_inventoryId_idx" ON "stock_reservations"("inventoryId");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfers_actionId_key" ON "stock_transfers"("actionId");

-- CreateIndex
CREATE INDEX "stock_transfers_productId_idx" ON "stock_transfers"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "customer_notifications_actionId_key" ON "customer_notifications"("actionId");

-- CreateIndex
CREATE INDEX "customer_notifications_orderId_idx" ON "customer_notifications"("orderId");
