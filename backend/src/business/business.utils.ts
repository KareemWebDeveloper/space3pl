import { NotFoundException } from '@nestjs/common';
import { PaginationDto } from '../common/dto/pagination.dto';

export function requireRecord<T>(record: T | null, resource: string): T {
  if (record === null) throw new NotFoundException(`${resource} not found`);
  return record;
}

export async function page<T>(items: PromiseLike<T[]>, count: PromiseLike<number>, query: PaginationDto) {
  const [data, total] = await Promise.all([items, count]);
  return { data, page: query.page, limit: query.limit, total };
}

export function pagination(query: PaginationDto) {
  return { skip: (query.page - 1) * query.limit, take: query.limit, orderBy: { id: 'asc' as const } };
}
