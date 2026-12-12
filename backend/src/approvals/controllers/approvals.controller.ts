import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Roles } from '../../auth/auth.guard';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { UserRole } from '../../common/statuses';
import { ApprovalDecisionDto, ApprovalDto, ApprovedExecutionDto } from '../dto/approvals.dto';
import { ApprovalsService } from '../services/approvals.service';

@ApiTags('approvals')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get()
  @ApiPaginatedResponse(ApprovalDto)
  list(@Query() query: PaginationDto) { return this.approvals.list(query); }

  @Get(':id')
  @ApiOkResponse({ type: ApprovalDto })
  detail(@Param('id') id: string) { return this.approvals.detail(id); }

  @Post(':id/decision')
  @Roles(UserRole.OWNER)
  @ApiCreatedResponse({ type: ApprovalDto, description: 'Records the decision and executes actions when automatic execution was requested.' })
  decide(@Param('id') id: string, @Req() request: { user: { id: string } }, @Body() body: ApprovalDecisionDto) {
    return this.approvals.decide(id, request.user.id, body);
  }

  @Post(':id/execute')
  @Roles(UserRole.OWNER)
  @ApiCreatedResponse({ type: ApprovedExecutionDto, description: 'Executes or safely retries an approved proposal.' })
  execute(@Param('id') id: string, @Req() request: { user: { id: string } }) {
    return this.approvals.execute(id, request.user.id);
  }
}
