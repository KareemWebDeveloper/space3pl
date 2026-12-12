import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiPaginatedResponse } from '../../../common/decorators/api-paginated-response.decorator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { OrderDetailDto, OrderDto } from '../dto/order.dto';
import { OrdersService } from '../services/orders.service';

@ApiTags('orders')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @ApiPaginatedResponse(OrderDto)
  list(@Query() query: PaginationDto) { return this.orders.list(query); }

  @Get(':id')
  @ApiOkResponse({ type: OrderDetailDto })
  @ApiNotFoundResponse()
  detail(@Param('id') id: string) { return this.orders.detail(id); }
}
