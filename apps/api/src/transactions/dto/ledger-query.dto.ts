import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min, Validate } from 'class-validator';
import { Direction, MAX_AMOUNT_PAISE, SourceKind, TxnType } from '@et/domain';
import { IsDayKey } from '../../common';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value);
/** ?categoryId=a&categoryId=b arrives as an array, a single one as a string. */
const toArray = ({ value }: { value: unknown }) => (value === undefined ? undefined : Array.isArray(value) ? value : [value]);

export class LedgerQueryDto {
  @ApiPropertyOptional({ format: 'date', description: 'First IST day included', example: '2026-10-01' })
  @IsOptional()
  @Validate(IsDayKey)
  from?: string;

  @ApiPropertyOptional({ format: 'date', description: 'Last IST day included', example: '2026-10-31' })
  @IsOptional()
  @Validate(IsDayKey)
  to?: string;

  @ApiPropertyOptional({ enum: Object.values(Direction), enumName: 'Direction' })
  @IsOptional()
  @IsIn(Object.values(Direction))
  direction?: Direction;

  @ApiPropertyOptional({ type: [String], format: 'uuid', description: 'Repeat for several categories' })
  @IsOptional()
  @Transform(toArray)
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  categoryId?: string[];

  @ApiPropertyOptional({ enum: Object.values(TxnType), enumName: 'TxnType' })
  @IsOptional()
  @IsIn(Object.values(TxnType))
  type?: TxnType;

  @ApiPropertyOptional({ enum: Object.values(SourceKind), enumName: 'SourceKind' })
  @IsOptional()
  @IsIn(Object.values(SourceKind))
  source?: SourceKind;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  accountId?: string;

  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: MAX_AMOUNT_PAISE })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_PAISE)
  minAmountPaise?: number;

  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: MAX_AMOUNT_PAISE })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_PAISE)
  maxAmountPaise?: number;

  @ApiPropertyOptional({ description: 'Merchant or note contains this, any case', minLength: 1, maxLength: 60 })
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Length(1, 60)
  q?: string;

  @ApiPropertyOptional({ description: 'Only spends no rule could categorize (sitting in Other)' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  needsCategory?: boolean;

  @ApiPropertyOptional({ description: 'nextCursor from the previous page' })
  @IsOptional()
  @IsString()
  @Length(1, 200)
  cursor?: string;

  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 100, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class RecategorizeDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  categoryId: string;

  @ApiPropertyOptional({ default: false, description: 'Also move other rows from this merchant and remember it for new ones' })
  @IsOptional()
  @IsBoolean()
  applyToMerchant?: boolean;
}
