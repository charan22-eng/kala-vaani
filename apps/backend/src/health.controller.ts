import { Controller, Get, Header, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from './database/prisma.service';

@Controller('health')
export class HealthController {
  private pending?: Promise<unknown>;

  constructor(private readonly db: PrismaService) {}

  @Get('live')
  @Header('Cache-Control', 'no-store')
  live() {
    return { status: 'alive' };
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  async ready() {
    // Bound the number of pending queries even if the database stalls.
    const probe = this.pending ??= this.db.$queryRaw`
      SELECT p.available_stock, o.stock_debited, t.id
      FROM products p, orders o, support_tickets t, wishlist_items w WHERE FALSE
    `.finally(() => { this.pending = undefined; });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([probe, new Promise((_, reject) => {
        timer = setTimeout(reject, 2500);
      })]);
      return { status: 'ready' };
    } catch {
      throw new ServiceUnavailableException('Service unavailable');
    } finally {
      clearTimeout(timer);
    }
  }
}
