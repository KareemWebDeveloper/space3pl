import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, ValidateIf } from 'class-validator';
import { ApprovalDto } from '../../approvals/dto/approvals.dto';
import { WorkflowExecutionMode } from '../workflow.constants';

export class CreateWorkflowDto {
  @ApiPropertyOptional({ enum: WorkflowExecutionMode, default: WorkflowExecutionMode.AI })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsEnum(WorkflowExecutionMode)
  executionMode?: WorkflowExecutionMode;

  @ApiPropertyOptional({ description: 'Defaults to true for AI workflows and false for deterministic workflows. Set false for AI analysis only.' })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsBoolean()
  requireApproval?: boolean;

  @ApiPropertyOptional({ default: false, description: 'Execute simulated actions automatically after approval; requires an approval-enabled AI workflow.' })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsBoolean()
  executeApprovedActions?: boolean;
}

export class WorkflowOrderDto {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
  @ApiProperty() primaryWarehouseId!: string;
  @ApiProperty() destinationZone!: string;
}

export class WorkflowAgentDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() role!: string;
  @ApiProperty() status!: string;
}

export class WorkflowStepDto {
  @ApiProperty() id!: string;
  @ApiProperty() stepKey!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ type: Object, nullable: true }) input!: unknown;
  @ApiProperty({ type: Object, nullable: true }) output!: unknown;
  @ApiProperty({ type: String, nullable: true }) error!: string | null;
  @ApiProperty({ type: Date, nullable: true }) startedAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) completedAt!: Date | null;
  @ApiProperty({ type: WorkflowAgentDto, nullable: true }) agent!: WorkflowAgentDto | null;
}

export class WorkflowEventDto {
  @ApiProperty() id!: string;
  @ApiProperty() eventType!: string;
  @ApiProperty() message!: string;
  @ApiProperty({ type: Object, nullable: true }) metadata!: unknown;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ type: WorkflowAgentDto, nullable: true }) agent!: WorkflowAgentDto | null;
}

export class WorkflowActionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) approvalId!: string | null;
  @ApiProperty() actionKey!: string;
  @ApiProperty() type!: string;
  @ApiProperty({ type: Object }) parameters!: unknown;
  @ApiProperty() status!: string;
  @ApiProperty({ type: Object, nullable: true }) result!: unknown;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ type: Date, nullable: true }) completedAt!: Date | null;
}

export class WorkflowDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() type!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ enum: WorkflowExecutionMode }) executionMode!: WorkflowExecutionMode;
  @ApiProperty({ type: String, nullable: true }) currentStep!: string | null;
  @ApiProperty() orderId!: string;
  @ApiProperty({ type: Date, nullable: true }) startedAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) completedAt!: Date | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
  @ApiProperty({ type: WorkflowOrderDto }) order!: WorkflowOrderDto;
}

export class WorkflowDetailDto extends WorkflowDto {
  @ApiProperty({ type: [WorkflowStepDto] }) steps!: WorkflowStepDto[];
  @ApiProperty({ type: [WorkflowEventDto] }) events!: WorkflowEventDto[];
  @ApiProperty({ type: [WorkflowActionDto] }) actions!: WorkflowActionDto[];
  @ApiProperty({ type: [ApprovalDto], description: 'Most recent persisted approval, if any.' }) approvals!: ApprovalDto[];
}
