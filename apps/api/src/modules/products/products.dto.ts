import {
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { AVATAR_ID_INPUTS } from '../avatar/avatar.util';

export const PRODUCT_STATUSES = ['DRAFT', 'ACTIVE', 'SOLD_OUT', 'ARCHIVED'] as const;
export type ProductStatusInput = (typeof PRODUCT_STATUSES)[number];

export class CreateProductDto {
  // sellerId comes from the JWT (see ProductsController), never the body.
  @IsString()
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsInt()
  @Min(0)
  pricePaise!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  compareAtPaise?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  stock?: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  brand?: string;

  /** Product type facet, e.g. "Earbuds", "Headphones", "Smartwatch". */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  type?: string;

  /** Image URLs (e.g. from POST /uploads/image -> /uploads/<file>). */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  imageUrls?: string[];

  /** Uploaded product demo video URL (POST /uploads/video). */
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  videoUrl?: string | null;

  /** Suggested live-auction start (paise), e.g. 100 = ₹1 start. */
  @IsOptional()
  @IsInt()
  @Min(0)
  auctionStartPricePaise?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  auctionIncrementPaise?: number;

  /**
   * AI avatar presenter (aria | kabir | meera | sana | pip; legacy 'mia' ->
   * 'aria'). Omitted = inherit the seller profile's default avatar.
   */
  @IsOptional()
  @IsIn(AVATAR_ID_INPUTS)
  avatarId?: string;

  @IsOptional()
  @IsEnum(PRODUCT_STATUSES)
  status?: ProductStatusInput;
}

/** PATCH /products/:id — every field optional, owner/admin only. */
export class UpdateProductDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  pricePaise?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  compareAtPaise?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  stock?: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  brand?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  type?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  imageUrls?: string[];

  /** Uploaded product demo video URL (POST /uploads/video). */
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  videoUrl?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(5)
  rating?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  ratingCount?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  auctionStartPricePaise?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  auctionIncrementPaise?: number;

  /** AI avatar presenter; changing it clears the cached script. */
  @IsOptional()
  @IsIn(AVATAR_ID_INPUTS)
  avatarId?: string;

  @IsOptional()
  @IsEnum(PRODUCT_STATUSES)
  status?: ProductStatusInput;
}
