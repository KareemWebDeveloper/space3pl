import { Injectable } from '@nestjs/common';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { PrismaService } from '../../../database/prisma.service';
import { page, pagination, requireRecord } from '../../business.utils';

const productSelect = { id: true, sku: true, name: true, createdAt: true } as const;

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  list(query: PaginationDto) {
    return page(this.prisma.product.findMany({ ...pagination(query), select: productSelect }), this.prisma.product.count(), query);
  }

  async detail(id: string) {
    return requireRecord(await this.prisma.product.findUnique({ where: { id }, select: productSelect }), 'Product');
  }
}
