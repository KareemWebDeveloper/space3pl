import { Body, Controller, Get, Param, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../auth/auth.guard';
import { UserRole } from '../../common/statuses';
import { AgentInstructionsDto, AgentInstructionsListDto, UpdateAgentInstructionsDto } from '../dto/agent-instructions.dto';
import { AgentInstructionsService } from '../services/agent-instructions.service';

@ApiTags('agents')
@ApiBearerAuth()
@Controller('agents')
export class AgentInstructionsController {
  constructor(private readonly instructions: AgentInstructionsService) {}

  @Get()
  @ApiOkResponse({ type: AgentInstructionsListDto })
  async list(@Req() request: { user: { role: UserRole } }) {
    return { canEdit: request.user.role === UserRole.OWNER, agents: await this.instructions.list() };
  }

  @Put(':id/instructions')
  @Roles(UserRole.OWNER)
  @ApiOkResponse({ type: AgentInstructionsDto })
  update(@Param('id') id: string, @Body() body: UpdateAgentInstructionsDto, @Req() request: { user: { id: string } }) {
    return this.instructions.update(id, body.instruction, body.version, request.user.id);
  }
}
