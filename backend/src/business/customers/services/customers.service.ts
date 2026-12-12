import { Injectable } from '@nestjs/common';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { PrismaService } from '../../../database/prisma.service';
import { page, pagination, requireRecord } from '../../business.utils';

const customerSelect = { id: true, name: true, email: true, createdAt: true } as const;

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  list(query: PaginationDto) {
    return page(this.prisma.customer.findMany({ ...pagination(query), select: customerSelect }), this.prisma.customer.count(), query);
  }

  async detail(id: string) {
    return requireRecord(await this.prisma.customer.findUnique({ where: { id }, select: customerSelect }), 'Customer');
  }
}
