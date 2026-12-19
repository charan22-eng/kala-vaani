import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, HttpException,
  NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Request, Response } from 'express';
import { randomBytes, createHash } from 'node:crypto';
import { IsArray, IsIn, IsInt, IsString, IsUUID, Matches, Max, Min, ArrayMaxSize, ArrayMinSize, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../database/prisma.service';
import { OrdersService } from './orders.service';
import { CreateOrderDto, OrderItemDto } from './dto/create-order.dto';
import { indiaDay, unitPaise } from './commerce';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

class Campaign {
  @IsString() @Matches(/^(?:[A-Z0-9_-]{3,24})?$/) code!: string;
  @IsInt() @Min(0) @Max(90) percent!: number;
  @IsInt() @Min(1) @Max(90) days!: number;
}
class Quote {
  @Matches(/^[A-Z0-9_-]{3,24}$/) coupon!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => OrderItemDto)
  items!: OrderItemDto[];
}
class Event {
  @IsUUID() productId!: string;
  @IsIn(['share','app','web','recommendation','repeat']) source!: string;
  @IsIn(['views','adds']) kind!: 'views' | 'adds';
}

const read = (file: string) => readFileSync(join(__dirname, '../../public', file), 'utf8');

@Controller('shop')
export class ShopController {
  constructor(private readonly db: PrismaService, private readonly orders: OrdersService) {}
  private readonly rates = new Map<string, number>();
  private window = 0;
  private limit(req: Request, group: string, max: number) {
    const minute = Math.floor(Date.now() / 60000);
    if (this.window !== minute) { this.window = minute; this.rates.clear(); }
    const key = group + req.ip;
    const n = (this.rates.get(key) ?? 0) + 1;
    if (n > max) throw new HttpException('Try again shortly.', 429);
    this.rates.set(key, n);
  }

  @Get()
  @Header('Content-Type','text/html; charset=utf-8')
  @Header('Content-Security-Policy', "default-src 'self'; img-src https:; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
  home() { return read('shop.html'); }

  @Get('client.js')
  @Header('Content-Type','application/javascript; charset=utf-8')
  script() { return read('shop.js'); }

  @Patch('campaign/:id')
  @UseGuards(JwtAuthGuard)
  async campaign(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() input: Campaign) {
    if (!!input.code !== !!input.percent) throw new BadRequestException('Enter a code and discount together.');
    const data = { promoCode: input.code || null, promoPercent: input.percent || null,
      promoEnd: input.code ? new Date(Date.now() + input.days * 86400000) : null };
    const changed = await this.db.pricing.updateMany({ where: {
      productId: id, product: { artisanId: user.id, status: 'PUBLISHED' },
    }, data });
    if (!changed.count) throw new NotFoundException('Listing unavailable');
    return data;
  }

  @Post('quote')
  async quote(@Body() dto: Quote, @Req() req: Request) {
    this.limit(req, 'quote', 120);
    const products = await this.db.product.findMany({ where: {
      id: { in: dto.items.map(i => i.productId) }, status: 'PUBLISHED', artisan: { isActive: true },
    }, include: { pricing: true } });
    if (products.length !== dto.items.length) throw new BadRequestException('Check your cart.');
    let base = 0, quotedPaise = 0;
    for (const line of dto.items) {
      const p = products.find(p => p.id === line.productId)!;
      if (!p.pricing || line.expectedPrice !== Number(p.pricing.aiRecommendedPrice)
        || line.quantity > Math.min(p.baseStock, p.availableStock)) throw new BadRequestException('Refresh your cart.');
      base += unitPaise(p.pricing) * line.quantity;
      quotedPaise += unitPaise(p.pricing, dto.coupon) * line.quantity;
    }
    if (quotedPaise >= base || base > 9999999999) throw new BadRequestException('No eligible offer.');
    return { quotedPaise, savings: (base - quotedPaise) / 100 };
  }

  @Post('event')
  async event(@Body() body: Event, @Req() req: Request) {
    this.limit(req, 'event', 600);
    const p = await this.db.product.findFirst({ where: { id: body.productId, status: 'PUBLISHED' }, select: { artisanId: true } });
    if (!p) throw new NotFoundException();
    const key = { day: indiaDay(), artisanId: p.artisanId, source: body.source };
    await this.db.trafficDay.upsert({ where: { day_artisanId_source: key },
      create: { ...key, [body.kind]: 1 }, update: { [body.kind]: { increment: 1 } } });
    return { ok: true };
  }

  private guest(req: Request) {
    const key = /(?:^|; *)kv_guest=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
    if (req.header('X-KV-Shop') !== '1' || !key) throw new ForbiddenException('Reload the shop to continue.');
    return createHash('sha256').update('guest:' + key).digest('hex').slice(0,32)
      .replace(/(.{8})(.{4}).(.{3}).(.{3})(.{12})/, '$1-$2-4$3-a$4-$5');
  }

  @Post('session')
  session(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (req.header('X-KV-Shop') !== '1') throw new ForbiddenException();
    if (!/(?:^|; *)kv_guest=[a-f0-9]{64}(?:;|$)/.test(req.headers.cookie ?? '')) {
      res.cookie('kv_guest', randomBytes(32).toString('hex'), { httpOnly: true, sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production', maxAge: 30 * 86400000 });
    }
    return { ready: true };
  }

  @Post('forget')
  forget(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.guest(req);
    res.clearCookie('kv_guest', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
    return { ok: true };
  }

  @Post('checkout')
  async checkout(@Req() req: Request, @Body() dto: CreateOrderDto) {
    const buyerId = this.guest(req);
    this.limit(req, 'orders', 12);
    if (!dto.requestId || dto.inquiryId || dto.paymentMethod !== 'COD' || !dto.items.length ||
        dto.items.some(i => !i.expectedPrice) || !/^[6-9]\d{9}$/.test(dto.buyerPhone)
        || dto.shippingAddress.trim().length < 12 || dto.shippingAddress.length > 600 || (dto.buyerNotes?.length ?? 0) > 500)
      throw new BadRequestException('Check your address, Indian mobile number and cart.');
    dto.source = dto.source === 'share' || dto.source === 'repeat' ? dto.source : 'web';
    await this.db.user.createMany({ data: [{id: buyerId, roles: ['BUYER']}], skipDuplicates: true });
    const order = await this.orders.createOrder(buyerId, dto);
    return { orderIds: order.orderIds, totalAmount: order.totalAmount };
  }

  @Get('orders')
  async history(@Req() req: Request) {
    const rows = await this.orders.getBuyerOrders(this.guest(req));
    return rows.map(o => ({ id: o.id, status: o.status, shipment: o.shipment, totalAmount: o.totalAmount,
      items: o.items, returnState: o.returnState }));
  }

  @Post('orders/:id/return')
  requestReturn(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body('body') body: string) {
    return this.orders.requestReturn(this.guest(req), id, body);
  }

  @Post('orders/:id/:action')
  async action(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Param('action') action: string) {
    const buyerId = this.guest(req);
    if (action === 'cancel') await this.orders.cancel(id, buyerId);
    else if (action === 'received') await this.orders.updateOrderStatus(id, buyerId, 'DELIVERED', []);
    else throw new BadRequestException();
    return { ok: true };
  }
}
