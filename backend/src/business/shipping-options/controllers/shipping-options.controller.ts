import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiPaginatedResponse } from '../../../common/decorators/api-paginated-response.decorator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { ShippingOptionDto } from '../dto/shipping-option.dto';
import { ShippingOptionsService } from '../services/shipping-options.service';

@ApiTags('shipping-options')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('shipping-options')
export class ShippingOptionsController {
  constructor(private readonly shippingOptions: ShippingOptionsService) {}

  @Get()
  @ApiPaginatedResponse(ShippingOptionDto)
  list(@Query() query: PaginationDto) { return this.shippingOptions.list(query); }
}
