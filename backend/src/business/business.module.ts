import { Module } from '@nestjs/common';
import { CustomersModule } from './customers/customers.module';
import { InventoryModule } from './inventory/inventory.module';
import { OrdersModule } from './orders/orders.module';
import { ProductsModule } from './products/products.module';
import { ShippingOptionsModule } from './shipping-options/shipping-options.module';
import { TransferRoutesModule } from './transfer-routes/transfer-routes.module';
import { WarehousesModule } from './warehouses/warehouses.module';

@Module({
  imports: [
    OrdersModule, InventoryModule, WarehousesModule, ProductsModule,
    TransferRoutesModule, ShippingOptionsModule, CustomersModule,
  ],
})
export class BusinessModule {}
