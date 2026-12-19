import { Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { Prisma } from '@artisan/database';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../database/prisma.service';
import { MarketplaceService } from './marketplace.service';

const select = { id: true, category: true, artisanId: true, metadata: { select: { craftType: true } } } as const;
type Craft = Prisma.ProductGetPayload<{ select: typeof select }>;
type Signal = { product: Craft; reason: 'wishlist' | 'purchase' | 'related' };

const normalize = (value?: string | null) => value?.trim().toLowerCase();

// Input order breaks ties in favour of newer products. Show different artisans first.
export function rankCrafts(candidates: Craft[], signals: Signal[], limit: number, related = false) {
  const ranked = candidates.map(item => {
    let score = 0;
    let best = 0;
    let reason: Signal['reason'] | 'recent' = 'recent';
    for (const signal of signals) {
      const source = signal.product;
      const craft = normalize(item.metadata?.craftType);
      const weight = (craft && craft === normalize(source.metadata?.craftType) ? 5 : 0)
        + (normalize(item.category) === normalize(source.category) ? 3 : 0)
        + (item.artisanId === source.artisanId ? 2 : 0);
      score += weight;
      if (weight > best) {
        best = weight;
        reason = signal.reason;
      }
    }
    return { item, score, reason };
  }).filter(row => !related || row.score > 0).sort((a, b) => b.score - a.score);

  const seen = new Set<string>();
  const first = [], remaining = [];
  for (const row of ranked) {
    if (!row.score || seen.has(row.item.artisanId)) remaining.push(row);
    else first.push(row);
    seen.add(row.item.artisanId);
  }
  return first.concat(remaining).slice(0, limit);
}

@Controller('recommendations')
export class RecommendationsController {
  constructor(private readonly db: PrismaService, private readonly market: MarketplaceService) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  async personalized(@CurrentUser() user: AuthenticatedUser) {
    if (!user.roles.some(role => role === 'BUYER' || role === 'B2B_BUYER')) {
      throw new ForbiddenException('Buyer account required');
    }
    const buyerId = user.id;
    const delivered: Prisma.OrderWhereInput = {
      buyerId, status: 'DELIVERED',
      OR: [{ razorpayOrderId: null }, { razorpayPaymentId: { not: null } }],
    };
    const [saved, bought] = await Promise.all([
      this.db.wishlistItem.findMany({
        where: { buyerId, product: { status: 'PUBLISHED' } },
        select: { product: { select } }, orderBy: [{ createdAt: 'desc' }, { productId: 'desc' }], take: 30,
      }),
      this.db.orderItem.findMany({
        where: { order: delivered, product: { status: 'PUBLISHED' } },
        select: { product: { select } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 30,
      }),
    ]);
    return this.suggest([
      ...saved.map(({ product }) => ({ product, reason: 'wishlist' as const })),
      ...bought.map(({ product }) => ({ product, reason: 'purchase' as const })),
    ], {
      artisanId: { not: buyerId },
      savedBy: { none: { buyerId } },
      orderItems: { none: { order: delivered } },
    });
  }

  @Get('similar/:id')
  async similar(@Param('id', ParseUUIDPipe) id: string) {
    const product = await this.db.product.findFirst({ where: { id, status: 'PUBLISHED' }, select });
    if (!product) throw new NotFoundException('Product unavailable');
    return this.suggest([{ product, reason: 'related' }], { id: { not: id } }, true);
  }

  private async suggest(signals: Signal[], exclude: Prisma.ProductWhereInput, related = false) {
    const eligible: Prisma.ProductWhereInput = {
      ...exclude, artisan: { isActive: true }, status: 'PUBLISHED', availableStock: { gt: 0 }, baseStock: { gt: 0 },
      pricing: { aiRecommendedPrice: { gt: 0 } },
    };
    const seeds = signals.map(s => s.product);
    const match: Prisma.ProductWhereInput = { OR: [
      { artisanId: { in: seeds.map(s => s.artisanId) } },
      { category: { in: seeds.map(s => s.category), mode: 'insensitive' } },
      { metadata: { craftType: { in: seeds.flatMap(s => s.metadata?.craftType || []), mode: 'insensitive' } } },
    ] };
    const find = (where: Prisma.ProductWhereInput, take: number) => this.db.product.findMany({
      where, select, take, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const [matches, recent] = await Promise.all([
      signals.length ? find({ AND: [eligible, match] }, 120) : [],
      related ? [] : find(eligible, 36),
    ]);
    const unique = new Map([...matches, ...recent].map(item => [item.id, item]));
    const ranked = rankCrafts([...unique.values()], signals, related ? 6 : 20, related);
    if (!ranked.length) return [];
    const cards = await this.market.getFeed(1, ranked.length, ranked.map(row => row.item.id));
    const byId = new Map(cards.map(card => [card.id, card]));
    const ordered = ranked.flatMap(({ item, reason }) => {
      const card = byId.get(item.id);
      return card?.baseStock && card.price && card.price > 0 ? [{ ...card, reason }] : [];
    });
    return this.market.withStats(ordered);
  }
}
