import { IsUUID, IsEnum, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { BoardRole } from '../../shared/enums/board-role.enum';

export class AddBoardMemberDto {
  @ApiProperty({ example: 'uuid-of-user' })
  @IsUUID()
  @IsNotEmpty()
  userId: string;

  @ApiProperty({ enum: BoardRole, default: BoardRole.MEMBER })
  @IsEnum(BoardRole)
  role: BoardRole;
}
