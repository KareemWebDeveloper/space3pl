import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { TransferRoutesController } from './controllers/transfer-routes.controller';
import { TransferRoutesService } from './services/transfer-routes.service';

@Module({
  imports: [DatabaseModule],
  controllers: [TransferRoutesController],
  providers: [TransferRoutesService],
})
export class TransferRoutesModule {}
