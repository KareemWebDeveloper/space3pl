import { ApiProperty } from '@nestjs/swagger';

export class DashboardOrderPartyDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}

export class DashboardOrderDto {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
  @ApiProperty() placedAt!: Date;
  @ApiProperty() promisedDeliveryAt!: Date;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ type: DashboardOrderPartyDto }) customer!: DashboardOrderPartyDto;
  @ApiProperty({ type: DashboardOrderPartyDto }) primaryWarehouse!: DashboardOrderPartyDto;
  @ApiProperty() itemCount!: number;
}

export class DashboardRiskDto {
  @ApiProperty({ enum: ['STOCK_SHORTAGE', 'INVENTORY_UNVERIFIED', 'OVERDUE_DELIVERY'] })
  type!: 'STOCK_SHORTAGE' | 'INVENTORY_UNVERIFIED' | 'OVERDUE_DELIVERY';

  @ApiProperty() description!: string;
  @ApiProperty({ type: String, nullable: true }) productId!: string | null;
  @ApiProperty({ type: String, nullable: true }) productName!: string | null;
  @ApiProperty({ type: Number, nullable: true }) requestedQuantity!: number | null;
  @ApiProperty({ type: Number, nullable: true }) availableQuantity!: number | null;
}

export class DashboardAtRiskOrderDto extends DashboardOrderDto {
  @ApiProperty({ type: [DashboardRiskDto] }) risks!: DashboardRiskDto[];
}

export class DashboardApprovalDto {
  @ApiProperty() id!: string;
  @ApiProperty() workflowId!: string;
  @ApiProperty() orderId!: string;
  @ApiProperty() status!: string;
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
  @ApiProperty() createdAt!: Date;
}

export class DashboardWorkflowDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() type!: string;
  @ApiProperty() status!: string;
  @ApiProperty() executionMode!: string;
  @ApiProperty({ type: String, nullable: true }) currentStep!: string | null;
  @ApiProperty() orderId!: string;
  @ApiProperty() orderStatus!: string;
  @ApiProperty() customerName!: string;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}

export class DashboardDto {
  @ApiProperty({ type: [DashboardApprovalDto] }) pendingApprovals!: DashboardApprovalDto[];
  @ApiProperty({ type: [DashboardWorkflowDto] }) activeWorkflows!: DashboardWorkflowDto[];
  @ApiProperty({ type: [DashboardOrderDto] }) recentOrders!: DashboardOrderDto[];
  @ApiProperty({ type: [DashboardAtRiskOrderDto] }) atRiskOrders!: DashboardAtRiskOrderDto[];
}
