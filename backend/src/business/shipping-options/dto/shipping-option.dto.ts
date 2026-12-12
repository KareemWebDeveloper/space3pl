import { ApiProperty } from '@nestjs/swagger';

export class ShippingOptionDto {
  @ApiProperty() id!: string;
  @ApiProperty() warehouseId!: string;
  @ApiProperty() destinationZone!: string;
  @ApiProperty() serviceName!: string;
  @ApiProperty() durationHours!: number;
  @ApiProperty() costCents!: number;
  @ApiProperty() currency!: string;
}
