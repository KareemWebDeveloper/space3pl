import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiPaginatedResponse } from '../../../common/decorators/api-paginated-response.decorator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { CustomerDto } from '../dto/customer.dto';
import { CustomersService } from '../services/customers.service';

@ApiTags('customers')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @ApiPaginatedResponse(CustomerDto)
  list(@Query() query: PaginationDto) { return this.customers.list(query); }

  @Get(':id')
  @ApiOkResponse({ type: CustomerDto })
  @ApiNotFoundResponse()
  detail(@Param('id') id: string) { return this.customers.detail(id); }
}
