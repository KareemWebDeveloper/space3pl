import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

export class UpdateAgentInstructionsDto {
  @ApiProperty({ maxLength: 4000, description: 'Additional guidance; built-in safety rules remain in force.' })
  @IsString()
  @MaxLength(4000)
  @Matches(/^[\s\S]{1,4000}$/, { message: 'Instruction must be at most 4000 UTF-16 code units' })
  @Matches(/\S/, { message: 'Instruction must not be blank' })
  instruction!: string;

  @ApiProperty({ minimum: 0, description: 'Current instruction version for conflict detection.' })
  @IsInt()
  @Min(0)
  @Max(2147483646)
  version!: number;
}

export class AgentInstructionsDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() role!: string;
  @ApiProperty() instruction!: string;
  @ApiProperty() defaultInstruction!: string;
  @ApiProperty() version!: number;
}

export class AgentInstructionsListDto {
  @ApiProperty() canEdit!: boolean;
  @ApiProperty({ type: [AgentInstructionsDto] }) agents!: AgentInstructionsDto[];
}
