import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiPaginatedResponse } from '../../../common/decorators/api-paginated-response.decorator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { WarehouseDto } from '../dto/warehouse.dto';
import { WarehousesService } from '../services/warehouses.service';

@ApiTags('warehouses')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('warehouses')
export class WarehousesController {
  constructor(private readonly warehouses: WarehousesService) {}

  @Get()
  @ApiPaginatedResponse(WarehouseDto)
  list(@Query() query: PaginationDto) { return this.warehouses.list(query); }

  @Get(':id')
  @ApiOkResponse({ type: WarehouseDto })
  @ApiNotFoundResponse()
  detail(@Param('id') id: string) { return this.warehouses.detail(id); }
}
