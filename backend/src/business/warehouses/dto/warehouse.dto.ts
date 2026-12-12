import { ApiProperty } from '@nestjs/swagger';

export class WarehouseDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() location!: string;
  @ApiProperty() createdAt!: Date;
}
