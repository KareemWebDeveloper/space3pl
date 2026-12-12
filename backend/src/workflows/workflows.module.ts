import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { OrdersModule } from '../business/orders/orders.module';
import { AgentToolsService } from '../tools/services/agent-tools.service';
import { AgentExecutionAuditService } from '../agents/services/agent-execution-audit.service';
import { OrderAgentsService } from '../agents/services/order-agents.service';
import { AgentInstructionsService } from '../agents/services/agent-instructions.service';
import { AgentInstructionsController } from '../agents/controllers/agent-instructions.controller';
import { OpenAiProviderService } from '../ai/services/openai-provider.service';
import { AiConsentService } from '../ai/services/ai-consent.service';
import { AiConsentController } from '../ai/controllers/ai-consent.controller';
import { ApprovalProposalService } from '../approvals/services/approval-proposal.service';
import { ApprovalsController } from '../approvals/controllers/approvals.controller';
import { ApprovalsService } from '../approvals/services/approvals.service';
import { ApprovedFulfillmentService } from '../business/inventory/services/approved-fulfillment.service';
import { OrderWorkflowsController, WorkflowsController } from './controllers/workflows.controller';
import { WorkflowOrchestrator } from './workflow.orchestrator';
import { WorkflowStepsService } from './services/workflow-steps.service';
import { WorkflowsService } from './services/workflows.service';

@Module({
  imports: [DatabaseModule, OrdersModule],
  controllers: [OrderWorkflowsController, WorkflowsController, AiConsentController, ApprovalsController, AgentInstructionsController],
  providers: [WorkflowsService, WorkflowOrchestrator, WorkflowStepsService, ApprovalProposalService, ApprovalsService, ApprovedFulfillmentService, AgentToolsService, AgentExecutionAuditService,
    OrderAgentsService, AgentInstructionsService, OpenAiProviderService, AiConsentService],
})
export class WorkflowsModule {}
