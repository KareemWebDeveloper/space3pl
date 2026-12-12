import { ApiProperty } from '@nestjs/swagger';

export class OrderItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() orderId!: string;
  @ApiProperty() productId!: string;
  @ApiProperty() quantity!: number;
  @ApiProperty() unitPriceCents!: number;
}

export class OrderDto {
  @ApiProperty() id!: string;
  @ApiProperty() customerId!: string;
  @ApiProperty() primaryWarehouseId!: string;
  @ApiProperty() status!: string;
  @ApiProperty() destinationZone!: string;
  @ApiProperty() currency!: string;
  @ApiProperty() placedAt!: Date;
  @ApiProperty() promisedDeliveryAt!: Date;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
  @ApiProperty({ type: [OrderItemDto] }) items!: OrderItemDto[];
}

export class OrderPartyDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}

export class OrderProductDto extends OrderPartyDto {
  @ApiProperty() sku!: string;
}

export class OrderInventoryDto {
  @ApiProperty() quantityOnHand!: number;
  @ApiProperty() reservedQuantity!: number;
  @ApiProperty() availableQuantity!: number;
}

export class OrderDetailItemDto extends OrderItemDto {
  @ApiProperty({ type: OrderProductDto }) product!: OrderProductDto;
  @ApiProperty({ type: OrderInventoryDto, nullable: true }) inventory!: OrderInventoryDto | null;
}

export class OrderWorkflowDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() type!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ type: String, nullable: true }) currentStep!: string | null;
  @ApiProperty({ type: Date, nullable: true }) startedAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) completedAt!: Date | null;
  @ApiProperty() createdAt!: Date;
}

export class OrderDetailDto extends OrderDto {
  @ApiProperty({ type: OrderPartyDto }) customer!: OrderPartyDto;
  @ApiProperty({ type: OrderPartyDto }) primaryWarehouse!: OrderPartyDto;
  @ApiProperty({ type: [OrderDetailItemDto] }) declare items: OrderDetailItemDto[];
  @ApiProperty({ type: [OrderWorkflowDto] }) workflows!: OrderWorkflowDto[];
}
