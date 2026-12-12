import { ApiExtraModels, ApiProperty, getSchemaPath } from '@nestjs/swagger';

class TransferProposalDto {
  @ApiProperty({ enum: ['TRANSFER_STOCK'] }) type!: 'TRANSFER_STOCK';
  @ApiProperty() productId!: string;
  @ApiProperty() quantity!: number;
  @ApiProperty() originWarehouseId!: string;
  @ApiProperty() destinationWarehouseId!: string;
  @ApiProperty() routeId!: string;
}

class ReservationProposalDto {
  @ApiProperty({ enum: ['RESERVE_STOCK'] }) type!: 'RESERVE_STOCK';
  @ApiProperty() productId!: string;
  @ApiProperty() quantity!: number;
  @ApiProperty() warehouseId!: string;
}

class ProposalOrderDto {
  @ApiProperty() primaryWarehouseId!: string;
  @ApiProperty() destinationZone!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ format: 'date-time' }) promisedDeliveryAt!: string;
}

class ProposalRouteDto {
  @ApiProperty() id!: string;
  @ApiProperty() originWarehouseId!: string;
  @ApiProperty() destinationWarehouseId!: string;
  @ApiProperty() durationHours!: number;
  @ApiProperty() costCents!: number;
  @ApiProperty() currency!: string;
}

class ProposalShippingDto {
  @ApiProperty() id!: string;
  @ApiProperty() warehouseId!: string;
  @ApiProperty() destinationZone!: string;
  @ApiProperty() serviceName!: string;
  @ApiProperty() durationHours!: number;
  @ApiProperty() costCents!: number;
  @ApiProperty() currency!: string;
}

@ApiExtraModels(TransferProposalDto, ReservationProposalDto)
export class ProposalDto {
  @ApiProperty({ enum: [1] }) version!: 1;
  @ApiProperty() workflowId!: string;
  @ApiProperty() orderId!: string;
  @ApiProperty({ type: ProposalOrderDto }) order!: ProposalOrderDto;
  @ApiProperty({
    type: 'array',
    items: { oneOf: [{ $ref: getSchemaPath(TransferProposalDto) }, { $ref: getSchemaPath(ReservationProposalDto) }] },
  })
  actions!: (TransferProposalDto | ReservationProposalDto)[];
  @ApiProperty({ type: [ProposalRouteDto] }) transferRoutes!: ProposalRouteDto[];
  @ApiProperty({ type: ProposalShippingDto }) shippingSelection!: ProposalShippingDto;
}

export class ApprovalProposalPreviewDto {
  @ApiProperty({ enum: ['PROPOSAL_PREVIEW'] }) status!: 'PROPOSAL_PREVIEW';
  @ApiProperty({ type: ProposalDto }) proposal!: ProposalDto;
  @ApiProperty({ description: 'SHA-256 of the current preview; not an approval or execution authorization.' })
  proposalHash!: string;
}

export class ApprovalProposalReviewDto {
  @ApiProperty({ enum: ['REVIEW_REQUIRED'] }) status!: 'REVIEW_REQUIRED';
  @ApiProperty({ enum: ['ORDER_NOT_PENDING', 'RECOMMENDATION_NO_LONGER_VALID', 'NO_STRATEGY'] })
  reason!: 'ORDER_NOT_PENDING' | 'RECOMMENDATION_NO_LONGER_VALID' | 'NO_STRATEGY';
}
