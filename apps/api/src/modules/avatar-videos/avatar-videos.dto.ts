import {
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class AvatarChapterDto {
  @IsInt()
  @Min(0)
  @Max(86400)
  startSeconds!: number;

  @IsString()
  @MaxLength(160)
  title!: string;

  @IsOptional()
  @IsString()
  productId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  script?: string;
}

export class CreateAvatarVideoDto {
  @IsString()
  @MaxLength(160)
  title!: string;

  /** Hosted MP4/HLS URL or /uploads/<file> from POST /uploads/video. */
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  videoUrl?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  posterUrl?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(86400)
  durationSeconds?: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  avatarId?: string;

  @IsOptional()
  @IsIn(['nuance', 'heygen', 'did', 'tavus', 'portrait', 'upload'])
  provider?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AvatarChapterDto)
  chapters?: AvatarChapterDto[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  productIds?: string[];

  @IsOptional()
  @IsIn(['DRAFT', 'PUBLISHED'])
  status?: 'DRAFT' | 'PUBLISHED';
}

export class UpdateAvatarVideoDto extends CreateAvatarVideoDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  declare title: string;
}

export class ScriptTemplateDto {
  @IsArray()
  @IsString({ each: true })
  productIds!: string[];

  @IsOptional()
  @IsString()
  @MaxLength(40)
  offerCode?: string;
}

export class NuanceSessionDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  productIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(40)
  offerCode?: string;

  /** 0 = calm, 1 = persona default, 2 = most expressive. */
  @IsOptional()
  expressiveness?: number;
}
