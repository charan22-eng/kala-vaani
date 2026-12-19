import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get,
  NotFoundException, Param, ParseUUIDPipe, Patch, Post, UseGuards,
} from '@nestjs/common';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Min } from 'class-validator';
import { Transform } from 'class-transformer';
import { UserRole } from '@artisan/database';
import { PrismaService } from '../database/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';

const trim = Transform(({ value }) => typeof value === 'string' ? value.trim() : value);
class Application {
  @IsUUID() sampleId!: string;
  @trim @IsString() @Length(20, 1200) statement!: string;
}
class Decision {
  @IsIn(['APPROVED', 'REJECTED', 'REVOKED']) status!: 'APPROVED' | 'REJECTED' | 'REVOKED';
  @IsOptional() @trim @IsString() @Length(3, 500) reason?: string;
}
class NewTicket {
  @IsIn(['ORDER', 'PAYMENT', 'DELIVERY', 'ACCOUNT', 'OTHER', 'DISPUTE']) category!: string;
  @IsOptional() @IsUUID() orderId?: string;
  @trim @IsString() @Length(3, 100) subject!: string;
  @trim @IsString() @Length(3, 2000) body!: string;
}
class Reply {
  @IsInt() @Min(0) revision!: number;
  @trim @IsString() @Length(1, 2000) body!: string;
  @IsIn(['REPLY', 'RESOLVE', 'REOPEN']) action!: 'REPLY' | 'RESOLVE' | 'REOPEN';
}

const thread = {
  messages: {
    orderBy: { revision: 'asc' },
    select: { body: true, staff: true, createdAt: true, revision: true },
  },
} as const;
const summary = {
  id: true, category: true, subject: true, orderId: true, status: true, revision: true, updatedAt: true,
} as const;

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class OperationsController {
  constructor(private readonly db: PrismaService) {}

  @Get('verification')
  @Roles(UserRole.ARTISAN)
  async mine(@CurrentUser() user: AuthenticatedUser) {
    const [application, products] = await Promise.all([
      this.db.sellerReview.findFirst({
        where: { sellerId: user.id }, orderBy: { submittedAt: 'desc' },
        select: { status: true, reason: true, sampleTitle: true, submittedAt: true, statement: true },
      }),
      this.db.product.findMany({
        where: { artisanId: user.id, status: 'PUBLISHED' }, orderBy: { createdAt: 'desc' },
        select: { id: true, category: true, translations: { select: { title: true }, take: 1 } },
      }),
    ]);
    return { application, samples: products.map(p => ({ id: p.id, title: p.translations[0]?.title || p.category })) };
  }

  @Post('verification')
  @Roles(UserRole.ARTISAN)
  async apply(@CurrentUser() user: AuthenticatedUser, @Body() input: Application) {
    const sample = await this.db.product.findFirst({
      where: { id: input.sampleId, artisanId: user.id, status: 'PUBLISHED',
        artisan: { isActive: true, roles: { has: 'ARTISAN' } } },
      include: {
        artisan: { select: { profile: true } }, translations: { take: 1 },
        media: { where: { mediaType: 'ORIGINAL_PHOTO' }, orderBy: { displayOrder: 'asc' }, take: 1 },
      },
    });
    const profile = sample?.artisan.profile;
    if (!sample || !profile?.fullName.trim()) throw new BadRequestException('Complete your profile and select your published work.');
    const inserted = await this.db.sellerReview.createManyAndReturn({
        skipDuplicates: true,
        data: {
          sellerId: user.id, activeSellerId: user.id, statement: input.statement,
          fullName: profile.fullName, businessName: profile.businessName,
          sampleId: sample.id, sampleTitle: sample.translations[0]?.title || sample.category,
          sampleImage: sample.media[0]?.url,
        }, select: { id: true, status: true },
    });
    if (!inserted.length) throw new ConflictException('An application is already active.');
    return inserted[0];
  }

  @Get('admin/verifications')
  @Roles(UserRole.ADMIN)
  reviews() {
    return this.db.sellerReview.findMany({
      where: { status: { in: ['PENDING', 'APPROVED'] } },
      orderBy: [{ status: 'asc' }, { submittedAt: 'asc' }],
    });
  }

  @Patch('admin/verifications/:id')
  @Roles(UserRole.ADMIN)
  async decide(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser, @Body() dto: Decision) {
    if (dto.status !== 'APPROVED' && !dto.reason) throw new BadRequestException('Explain what the seller should correct.');
    const review = await this.db.sellerReview.findUnique({ where: { id } });
    if (!review) throw new NotFoundException();
    if (review.sellerId === user.id) throw new ForbiddenException('You cannot review your own account.');
    const revoke = dto.status === 'REVOKED';
    const approve = dto.status === 'APPROVED';
    const changed = await this.db.sellerReview.updateMany({
      where: {
        id, status: revoke ? 'APPROVED' : 'PENDING',
        ...(approve && { seller: { isActive: true, roles: { has: 'ARTISAN' },
          profile: { is: { fullName: review.fullName, businessName: review.businessName } },
          products: { some: { id: review.sampleId, status: 'PUBLISHED' } },
        } }),
      },
      data: {
        status: dto.status, reason: approve ? null : dto.reason,
        activeSellerId: approve ? review.sellerId : null,
        ...(revoke ? { revokedBy: user.id, revokedAt: new Date() } : { reviewerId: user.id, reviewedAt: new Date() }),
      },
    });
    if (!changed.count) throw new ConflictException('Review or seller details changed. Refresh the queue.');
    return { status: dto.status };
  }

  @Post('support')
  async create(@Body() input: NewTicket, @CurrentUser() user: AuthenticatedUser) {
    const { orderId, subject, category, body } = input;
    if (orderId && !await this.db.order.findFirst({
      where: { id: orderId, OR: [{ buyerId: user.id }, { artisanId: user.id }] },
    })) throw new NotFoundException('Order unavailable.');
    return this.db.supportTicket.create({
      data: { subject, category, orderId,
        owner: { connectOrCreate: { where: { id: user.id }, create: {
          id: user.id, roles: user.roles.filter((role): role is UserRole => Object.values(UserRole).includes(role as UserRole)),
        } } },
        messages: { create: { authorId: user.id, staff: false, body, revision: 0 } },
      }, select: summary,
    });
  }

  @Get('support')
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.db.supportTicket.findMany({ where: { ownerId: user.id }, select: summary, orderBy: { updatedAt: 'desc' } });
  }

  @Get('admin/support')
  @Roles(UserRole.ADMIN)
  inbox() {
    return this.db.supportTicket.findMany({
      select: summary, orderBy: [{ status: 'asc' }, { updatedAt: 'asc' }],
    });
  }

  private scope(user: AuthenticatedUser, id: string) {
    return user.roles.includes('ADMIN') ? { id } : { id, ownerId: user.id };
  }

  @Get('support/:id')
  async detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    const ticket = await this.db.supportTicket.findFirst({
      where: this.scope(user, id), select: { ...summary, ...thread, ownerId: true },
    });
    if (!ticket) throw new NotFoundException();
    const { ownerId, ...data } = ticket;
    if (ticket.category === 'RETURN' && ticket.orderId) {
      const order = await this.db.order.findUnique({ where: { id: ticket.orderId },
        select: { returnState: true, razorpayOrderId: true, moneyStatus: true } });
      return { ...data, mine: ownerId === user.id, returnState: order?.returnState,
        prepaid: !!order?.razorpayOrderId, moneyStatus: order?.moneyStatus };
    }
    return { ...data, mine: ownerId === user.id };
  }

  @Post('support/:id/messages')
  async reply(@Param('id', ParseUUIDPipe) id: string, @Body() dto: Reply, @CurrentUser() user: AuthenticatedUser) {
    const ticket = await this.db.supportTicket.findFirst({ where: this.scope(user, id) });
    if (!ticket) throw new NotFoundException();
    const staff = ticket.ownerId !== user.id;
    if (ticket.revision !== dto.revision) throw new ConflictException('A new message arrived. Refresh the ticket.');
    if ((ticket.status === 'RESOLVED') !== (dto.action === 'REOPEN')) {
      throw new ConflictException('Refresh the ticket before changing its status.');
    }
    const status = dto.action === 'RESOLVE' ? 'RESOLVED' : staff && dto.action === 'REPLY' ? 'ANSWERED' : 'OPEN';
    return this.db.$transaction(async tx => {
      const changed = await tx.supportTicket.updateMany({
        where: { id, revision: dto.revision }, data: { status, revision: { increment: 1 } },
      });
      if (!changed.count) throw new ConflictException('Refresh the ticket before replying.');
      await tx.ticketMessage.create({ data: {
        ticketId: id, revision: dto.revision + 1, body: dto.body, authorId: user.id, staff,
      } });
      return { status, revision: dto.revision + 1 };
    });
  }
}
