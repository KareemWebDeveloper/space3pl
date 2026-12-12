import { ApiProperty } from '@nestjs/swagger';

export class ProductDto {
  @ApiProperty() id!: string;
  @ApiProperty() sku!: string;
  @ApiProperty() name!: string;
  @ApiProperty() createdAt!: Date;
}
