import { IsOptional, IsNumber } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class MoveColumnDto {
  @ApiPropertyOptional({ example: 1000.0, description: 'Position of predecessor column' })
  @IsOptional()
  @IsNumber()
  prevPosition?: number;

  @ApiPropertyOptional({ example: 2000.0, description: 'Position of successor column' })
  @IsOptional()
  @IsNumber()
  nextPosition?: number;
}
