import { BadRequestException, Body, Controller, ForbiddenException, Headers, HttpCode, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';
import { Order, Prisma } from '@artisan/database';
import { PrismaService } from '../database/prisma.service';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';

export function dispatchDetails(dto?: UpdateOrderStatusDto) {
  const carrier = dto?.carrier?.trim().toUpperCase();
  const trackingNumber = dto?.trackingNumber?.trim().toUpperCase();
  const date = dto?.estimatedDelivery;
  if (!carrier || !/^[A-Z0-9][A-Z0-9 .&-]{1,49}$/.test(carrier) ||
      !trackingNumber || !/^[A-Z0-9][A-Z0-9-]{3,49}$/.test(trackingNumber)) {
    throw new BadRequestException('Enter a courier and tracking number.');
  }
  let estimatedDelivery: Date | null = null;
  if (date) {
    estimatedDelivery = new Date(date + 'T00:00:00Z');
    const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(estimatedDelivery.getTime()) ||
        estimatedDelivery.toISOString().slice(0, 10) !== date || date < today) {
      throw new BadRequestException('Enter a valid delivery date in YYYY-MM-DD format.');
    }
  }
  return { carrier, trackingNumber, estimatedDelivery, shippingStage: 'SHIPPED' };
}

// Keep the timeline and notification jobs in the same transaction as each transition.
export async function recordEvent(tx: Prisma.TransactionClient, order: Order, stage: string) {
  const userIds = stage === 'PLACED' ? [order.artisanId] :
    ['DELIVERED', 'CANCELLED', 'REFUNDED', 'ARRIVED', 'RETURNED'].includes(stage)
      ? [order.artisanId, order.buyerId] : [order.buyerId];
  const devices = await tx.pushDevice.findMany({ where: { userId: { in: userIds } }, select: { id: true } });
  await tx.orderEvent.create({ data: {
    orderId: order.id, stage, jobs: { create: devices.map(d => ({ deviceId: d.id })) },
  } });
}

const stages = ['SHIPPED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'ARRIVED', 'RETURNED'];
const carrierEvents: Record<string, string> = {
  'IN TRANSIT': 'IN_TRANSIT', 'OUT FOR DELIVERY': 'OUT_FOR_DELIVERY',
  'DELIVERED': 'ARRIVED', 'RTO DELIVERED': 'RETURNED',
};

@Controller('webhooks')
export class TrackingController {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}

  @Post('tracking')
  @HttpCode(200)
  async receive(@Headers('x-api-key') key: string, @Body() body: Record<string, unknown>) {
    const secret = this.config.get<string>('SHIPROCKET_WEBHOOK_TOKEN');
    if (!secret || !key || Buffer.byteLength(secret) !== Buffer.byteLength(key) ||
        !timingSafeEqual(Buffer.from(key), Buffer.from(secret))) {
      throw new ForbiddenException('Invalid tracking token.');
    }
    const awb = String(body?.awb ?? '').trim().toUpperCase();
    const stage = carrierEvents[String(body?.shipment_status || body?.current_status).trim().toUpperCase()];
    if (!awb || !stage) return { updated: false };
    return this.prisma.$transaction(async tx => {
      const order = await tx.order.findFirst({ where: { carrier: 'SHIPROCKET', trackingNumber: awb, status: 'SHIPPED' } });
      if (!order || stages.indexOf(stage) <= stages.indexOf(order.shippingStage ?? 'SHIPPED')) {
        return { updated: false };
      }
      const changed = await tx.order.updateMany({
        where: { id: order.id, status: 'SHIPPED', shippingStage: order.shippingStage },
        data: { shippingStage: stage },
      });
      if (changed.count) await recordEvent(tx, order, stage);
      return { updated: !!changed.count };
    });
  }
}
