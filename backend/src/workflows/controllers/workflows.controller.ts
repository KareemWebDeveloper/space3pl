import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiExtraModels, ApiOkResponse, ApiTags, ApiUnauthorizedResponse, getSchemaPath } from '@nestjs/swagger';
import { Roles } from '../../auth/auth.guard';
import { ApprovalProposalService } from '../../approvals/services/approval-proposal.service';
import { ApprovalProposalPreviewDto, ApprovalProposalReviewDto } from '../../approvals/dto/approval-proposal.dto';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { UserRole } from '../../common/statuses';
import { CreateWorkflowDto, WorkflowDetailDto, WorkflowDto, WorkflowEventDto } from '../dto/workflow.dto';
import { WorkflowsService } from '../services/workflows.service';

type AuthenticatedRequest = { user: { id: string } };

@ApiTags('workflows')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('orders/:orderId/workflows')
export class OrderWorkflowsController {
  constructor(private readonly workflows: WorkflowsService) {}

  @Post()
  @Roles(UserRole.OWNER)
  @ApiCreatedResponse({ type: WorkflowDetailDto })
  create(@Param('orderId') orderId: string, @Req() request: AuthenticatedRequest, @Body() body: CreateWorkflowDto) {
    return this.workflows.create(orderId, request.user.id, body?.executionMode, body?.requireApproval, body?.executeApprovedActions);
  }
}

@ApiTags('workflows')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('workflows')
export class WorkflowsController {
  constructor(private readonly workflows: WorkflowsService, private readonly proposals: ApprovalProposalService) {}

  @Get()
  @ApiPaginatedResponse(WorkflowDto)
  list(@Query() query: PaginationDto) { return this.workflows.list(query); }

  @Get(':id')
  @ApiOkResponse({ type: WorkflowDetailDto })
  detail(@Param('id') id: string) { return this.workflows.detail(id); }

  @Get(':id/approval-proposal')
  @Roles(UserRole.OWNER)
  @ApiExtraModels(ApprovalProposalPreviewDto, ApprovalProposalReviewDto)
  @ApiOkResponse({ description: 'Read-only proposal preview or review-required reason', schema: {
    oneOf: [{ $ref: getSchemaPath(ApprovalProposalPreviewDto) }, { $ref: getSchemaPath(ApprovalProposalReviewDto) }],
  } })
  proposal(@Param('id') id: string) { return this.proposals.preview(id); }

  @Get(':id/events')
  @ApiPaginatedResponse(WorkflowEventDto)
  events(@Param('id') id: string, @Query() query: PaginationDto) { return this.workflows.events(id, query); }

  @Post(':id/start')
  @Roles(UserRole.OWNER)
  @ApiCreatedResponse({ type: WorkflowDetailDto })
  start(@Param('id') id: string, @Req() request: AuthenticatedRequest) { return this.workflows.control(id, 'start', request.user.id); }

  @Post(':id/pause')
  @Roles(UserRole.OWNER)
  @ApiCreatedResponse({ type: WorkflowDetailDto })
  pause(@Param('id') id: string, @Req() request: AuthenticatedRequest) { return this.workflows.control(id, 'pause', request.user.id); }

  @Post(':id/resume')
  @Roles(UserRole.OWNER)
  @ApiCreatedResponse({ type: WorkflowDetailDto })
  resume(@Param('id') id: string, @Req() request: AuthenticatedRequest) { return this.workflows.control(id, 'resume', request.user.id); }

  @Post(':id/cancel')
  @Roles(UserRole.OWNER)
  @ApiCreatedResponse({ type: WorkflowDetailDto })
  cancel(@Param('id') id: string, @Req() request: AuthenticatedRequest) { return this.workflows.control(id, 'cancel', request.user.id); }
}
