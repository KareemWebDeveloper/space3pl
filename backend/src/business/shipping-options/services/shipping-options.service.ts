import { Injectable } from '@nestjs/common';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { PrismaService } from '../../../database/prisma.service';
import { page, pagination } from '../../business.utils';

const shippingSelect = { id: true, warehouseId: true, destinationZone: true, serviceName: true, durationHours: true, costCents: true, currency: true } as const;

@Injectable()
export class ShippingOptionsService {
  constructor(private readonly prisma: PrismaService) {}

  list(query: PaginationDto) {
    return page(this.prisma.shippingOption.findMany({ ...pagination(query), select: shippingSelect }), this.prisma.shippingOption.count(), query);
  }
}
