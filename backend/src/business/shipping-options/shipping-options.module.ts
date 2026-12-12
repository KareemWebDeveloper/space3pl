import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { ShippingOptionsController } from './controllers/shipping-options.controller';
import { ShippingOptionsService } from './services/shipping-options.service';

@Module({
  imports: [DatabaseModule],
  controllers: [ShippingOptionsController],
  providers: [ShippingOptionsService],
})
export class ShippingOptionsModule {}
