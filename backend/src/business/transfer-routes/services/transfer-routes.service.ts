import { Injectable } from '@nestjs/common';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { PrismaService } from '../../../database/prisma.service';
import { page, pagination } from '../../business.utils';

const routeSelect = { id: true, originWarehouseId: true, destinationWarehouseId: true, durationHours: true, costCents: true, currency: true } as const;

@Injectable()
export class TransferRoutesService {
  constructor(private readonly prisma: PrismaService) {}

  list(query: PaginationDto) {
    return page(this.prisma.transferRoute.findMany({ ...pagination(query), select: routeSelect }), this.prisma.transferRoute.count(), query);
  }
}
