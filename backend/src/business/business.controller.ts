import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import {
  ApiPaginatedResponse, CustomerDto, InventoryDto, OrderDto, PaginationDto,
  ProductDto, ShippingOptionDto, TransferRouteDto, WarehouseDto,
} from './business.dto';
import { BusinessService } from './business.service';

@ApiTags('orders')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('orders')
export class OrdersController {
  constructor(private readonly business: BusinessService) {}

  @Get()
  @ApiPaginatedResponse(OrderDto)
  list(@Query() query: PaginationDto) { return this.business.orders(query); }

  @Get(':id')
  @ApiOkResponse({ type: OrderDto })
  @ApiNotFoundResponse()
  detail(@Param('id') id: string) { return this.business.order(id); }
}

@ApiTags('inventory')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('inventory')
export class InventoryController {
  constructor(private readonly business: BusinessService) {}

  @Get()
  @ApiPaginatedResponse(InventoryDto)
  list(@Query() query: PaginationDto) { return this.business.inventory(query); }

  @Get(':id')
  @ApiOkResponse({ type: InventoryDto })
  @ApiNotFoundResponse()
  detail(@Param('id') id: string) { return this.business.inventoryItem(id); }
}

@ApiTags('warehouses')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('warehouses')
export class WarehousesController {
  constructor(private readonly business: BusinessService) {}

  @Get()
  @ApiPaginatedResponse(WarehouseDto)
  list(@Query() query: PaginationDto) { return this.business.warehouses(query); }

  @Get(':id')
  @ApiOkResponse({ type: WarehouseDto })
  @ApiNotFoundResponse()
  detail(@Param('id') id: string) { return this.business.warehouse(id); }
}

@ApiTags('products')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('products')
export class ProductsController {
  constructor(private readonly business: BusinessService) {}

  @Get()
  @ApiPaginatedResponse(ProductDto)
  list(@Query() query: PaginationDto) { return this.business.products(query); }

  @Get(':id')
  @ApiOkResponse({ type: ProductDto })
  @ApiNotFoundResponse()
  detail(@Param('id') id: string) { return this.business.product(id); }
}

@ApiTags('transfer-routes')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('transfer-routes')
export class TransferRoutesController {
  constructor(private readonly business: BusinessService) {}

  @Get()
  @ApiPaginatedResponse(TransferRouteDto)
  list(@Query() query: PaginationDto) { return this.business.transferRoutes(query); }
}

@ApiTags('shipping-options')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('shipping-options')
export class ShippingOptionsController {
  constructor(private readonly business: BusinessService) {}

  @Get()
  @ApiPaginatedResponse(ShippingOptionDto)
  list(@Query() query: PaginationDto) { return this.business.shippingOptions(query); }
}

@ApiTags('customers')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('customers')
export class CustomersController {
  constructor(private readonly business: BusinessService) {}

  @Get()
  @ApiPaginatedResponse(CustomerDto)
  list(@Query() query: PaginationDto) { return this.business.customers(query); }

  @Get(':id')
  @ApiOkResponse({ type: CustomerDto })
  @ApiNotFoundResponse()
  detail(@Param('id') id: string) { return this.business.customer(id); }
}
