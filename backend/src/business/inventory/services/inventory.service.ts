import { Injectable } from '@nestjs/common';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { PrismaService } from '../../../database/prisma.service';
import { page, pagination, requireRecord } from '../../business.utils';
import { withAvailability } from '../inventory.utils';

const inventorySelect = { id: true, warehouseId: true, productId: true, quantityOnHand: true, reservedQuantity: true, updatedAt: true } as const;

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: PaginationDto) {
    const result = await page(this.prisma.warehouseInventory.findMany({ ...pagination(query), select: inventorySelect }), this.prisma.warehouseInventory.count(), query);
    return { ...result, data: result.data.map(withAvailability) };
  }

  async detail(id: string) {
    return withAvailability(requireRecord(await this.prisma.warehouseInventory.findUnique({ where: { id }, select: inventorySelect }), 'Inventory record'));
  }
}
