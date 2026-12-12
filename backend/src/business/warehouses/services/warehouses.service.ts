import { Injectable } from '@nestjs/common';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { PrismaService } from '../../../database/prisma.service';
import { page, pagination, requireRecord } from '../../business.utils';

const warehouseSelect = { id: true, name: true, location: true, createdAt: true } as const;

@Injectable()
export class WarehousesService {
  constructor(private readonly prisma: PrismaService) {}

  list(query: PaginationDto) {
    return page(this.prisma.warehouse.findMany({ ...pagination(query), select: warehouseSelect }), this.prisma.warehouse.count(), query);
  }

  async detail(id: string) {
    return requireRecord(await this.prisma.warehouse.findUnique({ where: { id }, select: warehouseSelect }), 'Warehouse');
  }
}
