import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsInt, IsOptional, IsString, MaxLength, Min,
  ValidateNested,
} from 'class-validator';

export class OrderItemDto {
  @IsString()
  productId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;
}

export class CreateOrderDto {
  // buyerId comes from the JWT (see OrdersController), never the body.
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items!: OrderItemDto[];

  @IsOptional()
  @IsString()
  addressId?: string;

  /** Coupon/offer code; applied server-side to the matching seller's order. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  offerCode?: string;

  /** Live show the checkout came from (show-scoped offers). */
  @IsOptional()
  @IsString()
  showId?: string;

  /**
   * Client-generated checkout key. Retrying POST /orders with the same
   * key returns the original orders instead of creating duplicates.
   */
  @IsOptional()
  @IsString()
  @MaxLength(128)
  idempotencyKey?: string;
}
