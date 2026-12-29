import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateRazorpayOrderDto {
  @IsString()
  orderId!: string;
}

export class VerifyRazorpayDto {
  @IsString()
  orderId!: string;

  @IsString()
  @MaxLength(128)
  razorpayOrderId!: string;

  @IsString()
  @MaxLength(128)
  razorpayPaymentId!: string;

  @IsString()
  @MaxLength(256)
  razorpaySignature!: string;

  /** Optional payment method label (upi/card/...) when the client knows it. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  method?: string;
}

export class DemoConfirmDto {
  @IsString()
  orderId!: string;
}
