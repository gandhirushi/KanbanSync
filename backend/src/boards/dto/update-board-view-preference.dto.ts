import { IsEnum } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { BoardViewType } from '../../shared/enums/board-view-type.enum';

export class UpdateBoardViewPreferenceDto {
  @ApiProperty({
    enum: BoardViewType,
    example: BoardViewType.LIST,
    description: 'Preferred board layout view for the current user',
  })
  @IsEnum(BoardViewType)
  viewType: BoardViewType;
}
