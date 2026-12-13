import { IsNotEmpty, IsUUID, IsOptional, IsNumber, IsInt } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class MoveTaskDto {
  @ApiProperty({ example: 'uuid-of-target-column' })
  @IsUUID()
  @IsNotEmpty()
  targetColumnId: string;

  @ApiPropertyOptional({
    example: 1000.0,
    description: 'Position of predecessor card in target column',
  })
  @IsOptional()
  @IsNumber()
  prevPosition?: number;

  @ApiPropertyOptional({
    example: 2000.0,
    description: 'Position of successor card in target column',
  })
  @IsOptional()
  @IsNumber()
  nextPosition?: number;

  @ApiPropertyOptional({
    example: 1,
    description: 'Expected task version for Optimistic Concurrency Control (OCC)',
  })
  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}
