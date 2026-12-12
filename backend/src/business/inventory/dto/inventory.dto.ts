import { ApiProperty } from '@nestjs/swagger';

export class InventoryDto {
  @ApiProperty() id!: string;
  @ApiProperty() warehouseId!: string;
  @ApiProperty() productId!: string;
  @ApiProperty() quantityOnHand!: number;
  @ApiProperty() reservedQuantity!: number;
  @ApiProperty() availableQuantity!: number;
  @ApiProperty() updatedAt!: Date;
}
