import { BadRequestException, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../database/prisma.service';
import { MarketplaceService } from './marketplace.service';

@Controller('wishlist')
@UseGuards(JwtAuthGuard)
export class WishlistController {
  constructor(private readonly db: PrismaService, private readonly market: MarketplaceService) {}

  private buyer(user: AuthenticatedUser) {
    if (!user.roles.some(role => role === 'BUYER' || role === 'B2B_BUYER')) {
      throw new ForbiddenException('Buyer account required');
    }
    return user.id;
  }

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser) {
    const buyerId = this.buyer(user);
    const saved = await this.db.wishlistItem.findMany({
      where: { buyerId, product: { status: 'PUBLISHED' } },
      select: { productId: true, alertPrice: true, watchRestock: true },
      orderBy: [{ createdAt: 'desc' }, { productId: 'desc' }],
    });
    if (!saved.length) return [];
    const ids = saved.map(row => row.productId);
    const products = await this.market.getFeed(1, ids.length, ids);
    const byId = new Map(products.map(item => [item.id, item]));
    return this.market.withStats(saved.flatMap(watch => {
      const item = byId.get(watch.productId);
      if (!item) return [];
      const baseline = watch.alertPrice == null ? null : Number(watch.alertPrice);
      return [{
        ...item, baseline, watchRestock: watch.watchRestock,
        priceDropped: baseline !== null && !!item.price && item.price < baseline,
        restocked: watch.watchRestock && !!item.baseStock && !!item.price,
      }];
    }));
  }

  @Put(':id/alerts')
  async watch(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) productId: string) {
    const buyerId = this.buyer(user);
    const product = await this.db.product.findFirst({
      where: { id: productId, status: 'PUBLISHED' },
      select: { availableStock: true, baseStock: true, pricing: { select: { aiRecommendedPrice: true } } },
    });
    if (!product) throw new NotFoundException('Product unavailable');
    const alertPrice = product.pricing?.aiRecommendedPrice;
    if (!alertPrice || !alertPrice.isPositive() || alertPrice.isZero()) throw new BadRequestException('Price unavailable');
    const watchRestock = Math.min(product.availableStock, product.baseStock) <= 0;
    const result = await this.db.wishlistItem.updateMany({
      where: { buyerId, productId }, data: { alertPrice, watchRestock },
    });
    if (!result.count) throw new NotFoundException('Save this craft first');
    return { enabled: true };
  }

  @Delete(':id/alerts')
  async unwatch(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) productId: string) {
    await this.db.wishlistItem.updateMany({
      where: { buyerId: this.buyer(user), productId }, data: { alertPrice: null, watchRestock: false },
    });
    return { enabled: false };
  }

  @Put(':id')
  async save(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) productId: string) {
    const buyerId = this.buyer(user);
    const product = await this.db.product.findFirst({
      where: { id: productId, status: 'PUBLISHED' }, select: { id: true },
    });
    if (!product) throw new NotFoundException('Product unavailable');
    // First saves can arrive together before the buyer has a local user row.
    await this.db.user.createMany({
      data: [{ id: buyerId, roles: [user.roles.includes('BUYER') ? 'BUYER' : 'B2B_BUYER'] }],
      skipDuplicates: true,
    });
    await this.db.wishlistItem.createMany({ data: [{ buyerId, productId }], skipDuplicates: true });
    return { productId, saved: true };
  }

  @Delete(':id')
  async remove(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) productId: string) {
    await this.db.wishlistItem.deleteMany({ where: { buyerId: this.buyer(user), productId } });
    return { productId, saved: false };
  }
}
