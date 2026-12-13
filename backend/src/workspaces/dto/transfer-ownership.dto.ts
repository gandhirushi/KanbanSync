import { IsNotEmpty, IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class TransferOwnershipDto {
  @ApiProperty({
    example: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    description: 'The user ID of the existing workspace member who will become the new owner',
  })
  @IsUUID('all', { message: 'newOwnerId must be a valid UUID' })
  @IsNotEmpty({ message: 'newOwnerId is required' })
  newOwnerId: string;
}
