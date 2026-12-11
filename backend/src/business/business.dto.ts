import { applyDecorators, Type } from '@nestjs/common';
import { ApiExtraModels, ApiOkResponse, ApiProperty, ApiPropertyOptional, getSchemaPath } from '@nestjs/swagger';
import { Type as TransformType } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class PaginationDto {
  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 1000000 })
  @IsOptional()
  @TransformType(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @TransformType(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export function ApiPaginatedResponse(model: Type<unknown>) {
  return applyDecorators(
    ApiExtraModels(model),
    ApiOkResponse({
      schema: {
        type: 'object',
        required: ['data', 'page', 'limit', 'total'],
        properties: {
          data: { type: 'array', items: { $ref: getSchemaPath(model) } },
          page: { type: 'integer' },
          limit: { type: 'integer' },
          total: { type: 'integer' },
        },
      },
    }),
  );
}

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

export class InventoryDto {
  @ApiProperty() id!: string;
  @ApiProperty() warehouseId!: string;
  @ApiProperty() productId!: string;
  @ApiProperty() quantityOnHand!: number;
  @ApiProperty() reservedQuantity!: number;
  @ApiProperty() availableQuantity!: number;
  @ApiProperty() updatedAt!: Date;
}

export class WarehouseDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() location!: string;
  @ApiProperty() createdAt!: Date;
}

export class ProductDto {
  @ApiProperty() id!: string;
  @ApiProperty() sku!: string;
  @ApiProperty() name!: string;
  @ApiProperty() createdAt!: Date;
}

export class CustomerDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() email!: string;
  @ApiProperty() createdAt!: Date;
}

export class TransferRouteDto {
  @ApiProperty() id!: string;
  @ApiProperty() originWarehouseId!: string;
  @ApiProperty() destinationWarehouseId!: string;
  @ApiProperty() durationHours!: number;
  @ApiProperty() costCents!: number;
  @ApiProperty() currency!: string;
}

export class ShippingOptionDto {
  @ApiProperty() id!: string;
  @ApiProperty() warehouseId!: string;
  @ApiProperty() destinationZone!: string;
  @ApiProperty() serviceName!: string;
  @ApiProperty() durationHours!: number;
  @ApiProperty() costCents!: number;
  @ApiProperty() currency!: string;
}
