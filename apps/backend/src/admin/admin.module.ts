import { OperationsController } from './operations.controller';
import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

@Module({
  controllers: [AdminController, OperationsController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}
