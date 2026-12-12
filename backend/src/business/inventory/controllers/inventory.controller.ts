import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiPaginatedResponse } from '../../../common/decorators/api-paginated-response.decorator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { InventoryDto } from '../dto/inventory.dto';
import { InventoryService } from '../services/inventory.service';

@ApiTags('inventory')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  @ApiPaginatedResponse(InventoryDto)
  list(@Query() query: PaginationDto) { return this.inventory.list(query); }

  @Get(':id')
  @ApiOkResponse({ type: InventoryDto })
  @ApiNotFoundResponse()
  detail(@Param('id') id: string) { return this.inventory.detail(id); }
}
