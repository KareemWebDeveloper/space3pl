import { ApiProperty } from '@nestjs/swagger';
import { Equals } from 'class-validator';
import { AI_CONSENT_POLICY_VERSION } from '../services/ai-consent.service';

export class GrantAiConsentDto {
  @ApiProperty({ enum: [true], description: 'Confirm the documented provider data-sharing policy.' })
  @Equals(true)
  confirmed!: boolean;
  @ApiProperty({ enum: [AI_CONSENT_POLICY_VERSION] })
  @Equals(AI_CONSENT_POLICY_VERSION)
  policyVersion!: number;
}
