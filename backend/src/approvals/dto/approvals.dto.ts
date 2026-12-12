import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { ProposalDto } from './approval-proposal.dto';

export enum ApprovalDecision {
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

export class ApprovalDecisionDto {
  @ApiProperty({ enum: ApprovalDecision }) @IsEnum(ApprovalDecision) decision!: ApprovalDecision;
  @ApiProperty({ pattern: '^[a-f0-9]{64}$' }) @Matches(/^[a-f0-9]{64}$/) proposalHash!: string;
  @ApiPropertyOptional({ maxLength: 1000 }) @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString() @MaxLength(1000) note?: string;
  @ApiPropertyOptional({ description: 'Override the workflow execution preference when approving.' })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsBoolean() executeApprovedActions?: boolean;
}

export class ApprovalDto {
  @ApiProperty() id!: string;
  @ApiProperty() workflowId!: string;
  @ApiProperty() status!: string;
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ type: ProposalDto, description: 'Immutable proposal snapshot, including actions and estimates.' })
  proposedActions!: ProposalDto;
  @ApiProperty() proposalHash!: string;
  @ApiProperty({ type: String, nullable: true }) decisionNote!: string | null;
  @ApiProperty({ type: String, nullable: true }) decidedBy!: string | null;
  @ApiProperty({ type: Date, nullable: true }) decidedAt!: Date | null;
  @ApiProperty() createdAt!: Date;
}

export class ApprovedExecutionDto {
  @ApiProperty({ enum: ['COMPLETED'] }) status!: 'COMPLETED';
  @ApiProperty() approvalId!: string;
  @ApiProperty() workflowId!: string;
}
