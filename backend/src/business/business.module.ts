import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import {
  CustomersController, InventoryController, OrdersController, ProductsController,
  ShippingOptionsController, TransferRoutesController, WarehousesController,
} from './business.controller';
import { BusinessService } from './business.service';

@Module({
  imports: [DatabaseModule],
  controllers: [
    OrdersController, InventoryController, WarehousesController, ProductsController,
    TransferRoutesController, ShippingOptionsController, CustomersController,
  ],
  providers: [BusinessService],
})
export class BusinessModule {}
