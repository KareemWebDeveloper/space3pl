import { ApiProperty } from '@nestjs/swagger';

export class TransferRouteDto {
  @ApiProperty() id!: string;
  @ApiProperty() originWarehouseId!: string;
  @ApiProperty() destinationWarehouseId!: string;
  @ApiProperty() durationHours!: number;
  @ApiProperty() costCents!: number;
  @ApiProperty() currency!: string;
}
