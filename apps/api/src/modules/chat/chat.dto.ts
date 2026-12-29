import { IsOptional, IsString, Length } from 'class-validator';

export class CreateThreadDto {
  @IsString()
  sellerId!: string;

  @IsOptional()
  @IsString()
  productId?: string;
}

export class SendMessageDto {
  @IsString()
  @Length(1, 2000)
  body!: string;
}
