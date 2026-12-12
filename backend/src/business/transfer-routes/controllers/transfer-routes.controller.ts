import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiPaginatedResponse } from '../../../common/decorators/api-paginated-response.decorator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { TransferRouteDto } from '../dto/transfer-route.dto';
import { TransferRoutesService } from '../services/transfer-routes.service';

@ApiTags('transfer-routes')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('transfer-routes')
export class TransferRoutesController {
  constructor(private readonly transferRoutes: TransferRoutesService) {}

  @Get()
  @ApiPaginatedResponse(TransferRouteDto)
  list(@Query() query: PaginationDto) { return this.transferRoutes.list(query); }
}
