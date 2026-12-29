import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SellerGuard } from '../auth/seller.guard';
import { CreateProductDto, UpdateProductDto } from './products.dto';
import { ProductsService } from './products.service';

const intOrUndefined = (v?: string) => {
  if (v === undefined || v === '') return undefined;
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? undefined : n;
};

@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  list(
    @Query('category') category?: string,
    @Query('brand') brand?: string,
    @Query('type') type?: string,
    @Query('minPricePaise') minPricePaise?: string,
    @Query('maxPricePaise') maxPricePaise?: string,
    @Query('q') q?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.products.list({
      category,
      brand,
      type,
      minPricePaise: intOrUndefined(minPricePaise),
      maxPricePaise: intOrUndefined(maxPricePaise),
      q,
      sort,
      page: intOrUndefined(page),
      limit: intOrUndefined(limit),
    });
  }

  // Declared before :id so "filters" is never treated as a product id.
  @Get('filters')
  filters() {
    return this.products.filters();
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.products.get(id);
  }

  @Post()
  @UseGuards(JwtAuthGuard, SellerGuard)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateProductDto) {
    return this.products.create(user, dto);
  }

  /** Owner or admin. */
  @Patch(':id')
  @UseGuards(JwtAuthGuard, SellerGuard)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.products.update(user, id, dto);
  }

  /** Owner or admin; archives instead of deleting when referenced. */
  @Delete(':id')
  @UseGuards(JwtAuthGuard, SellerGuard)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.products.remove(user, id);
  }
}

/** Seller's own catalog (all statuses) for the Sell tab. */
@Controller('seller')
export class SellerProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get('products')
  @UseGuards(JwtAuthGuard, SellerGuard)
  mine(
    @CurrentUser() user: AuthUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
  ) {
    return this.products.listMine(user, {
      page: intOrUndefined(page),
      limit: intOrUndefined(limit),
      status,
    });
  }
}
