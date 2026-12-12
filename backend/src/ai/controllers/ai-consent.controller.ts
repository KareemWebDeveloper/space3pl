import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../auth/auth.guard';
import { UserRole } from '../../common/statuses';
import { GrantAiConsentDto } from '../dto/ai-consent.dto';
import { AiConsentService } from '../services/ai-consent.service';

@ApiTags('ai-consent')
@ApiBearerAuth()
@Roles(UserRole.OWNER)
@Controller('ai/consent')
export class AiConsentController {
  constructor(private readonly consent: AiConsentService) {}

  @Get()
  status() { return this.consent.status(); }

  @Post()
  grant(@Body() _body: GrantAiConsentDto, @Req() request: { user: { id: string } }) {
    return this.consent.grant(request.user.id);
  }

  @Post('revoke')
  revoke(@Req() request: { user: { id: string } }) { return this.consent.revoke(request.user.id); }
}
