import { Body, Controller, HttpCode, Injectable, Logger, Post, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsIn, IsString, Matches } from 'class-validator';
import { PrismaService } from '../database/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';

const messages: Record<string, string[]> = {
  "PLACED": [
    "New order",
    "नया ऑर्डर",
    "కొత్త ఆర్డర్"
  ],
  "CONFIRMED": [
    "Order confirmed",
    "ऑर्डर की पुष्टि हुई",
    "ఆర్డర్ నిర్ధారించబడింది"
  ],
  "SHIPPED": [
    "Shipped",
    "भेज दिया गया",
    "పంపబడింది"
  ],
  "IN_TRANSIT": [
    "In transit",
    "रास्ते में है",
    "రవాణాలో ఉంది"
  ],
  "OUT_FOR_DELIVERY": [
    "Out for delivery",
    "डिलीवरी के लिए निकला",
    "డెలివరీకి బయలుదేరింది"
  ],
  "ARRIVED": [
    "Courier reports delivery",
    "कूरियर के अनुसार डिलीवरी हुई",
    "కొరియర్ ప్రకారం చేరింది"
  ],
  "RETURNED": [
    "Returned to sender",
    "विक्रेता को वापस",
    "విక్రేతకు తిరిగివచ్చింది"
  ],
  "DELIVERED": [
    "Delivery confirmed",
    "डिलीवरी की पुष्टि हुई",
    "డెలివరీ నిర్ధారించబడింది"
  ],
  "CANCELLED": [
    "Order cancelled",
    "ऑर्डर रद्द हुआ",
    "ఆర్డర్ రద్దయింది"
  ],
  "REFUNDED": [
    "Refund processed",
    "रिफंड हो गया",
    "డబ్బు తిరిగి ఇచ్చారు"
  ]
};

class DeviceDto {
  @IsString()
  @Matches(/^(Expo|Exponent)PushToken\[[\w-]{6,200}\]$/)
  token!: string;

  @IsIn(['en', 'hi', 'te'])
  language!: string;
}

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class DevicesController {
  constructor(private readonly db: PrismaService) {}

  @Post('register')
  @HttpCode(200)
  async register(@CurrentUser() user: AuthenticatedUser, @Body() dto: DeviceDto) {
    const { token, language } = dto;
    await this.db.$transaction(async tx => {
      // Delete the former registration and its pending jobs when a phone changes owners.
      await tx.pushDevice.deleteMany({ where: { token, userId: { not: user.id } } });
      await tx.pushDevice.upsert({ where: { token }, create: { token, language, userId: user.id }, update: { language } });
    });
    return { enabled: true };
  }

  @Post('unregister')
  @HttpCode(200)
  async unregister(@CurrentUser() user: AuthenticatedUser, @Body() dto: DeviceDto) {
    await this.db.pushDevice.deleteMany({ where: { token: dto.token, userId: user.id } });
    return { enabled: false };
  }
}

@Injectable()
export class PushWorker {
  private timer?: NodeJS.Timeout;
  private busy = false;
  private readonly logger = new Logger(PushWorker.name);

  constructor(private readonly db: PrismaService, private readonly config: ConfigService) {}

  onModuleInit() {
    if (this.config.get('EXPO_PUSH_ENABLED') !== 'true') return;
    this.timer = setInterval(() => {
      if (this.busy) return;
      this.busy = true;
      this.flush().catch(() => this.logger.warn('Notification processing interrupted'))
        .finally(() => { this.busy = false; });
    }, 15000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async flush() {
    const jobs = await this.db.pushJob.findMany({
      where: { dueAt: { lte: new Date() } }, orderBy: { dueAt: 'asc' }, take: 50,
      include: { device: true, event: true },
    });
    const key = this.config.get<string>('EXPO_ACCESS_TOKEN');
    for (const job of jobs) {
      const { id, device, event, ticket, attempts } = job;
      const where = { id };
      const claimed = await this.db.pushJob.updateMany({
        where: { id, attempts, dueAt: job.dueAt }, data: { attempts: { increment: 1 }, dueAt: new Date(Date.now() + 60000) },
      });
      if (!claimed.count) continue;
      const language = ['en', 'hi', 'te'].indexOf(device.language);
      const payload = ticket ? { ids: [ticket] } : {
        to: device.token, title: 'Kala Vaani', body: messages[event.stage]?.[language] ?? 'Order update',
        sound: 'default', channelId: 'orders', data: { screen: 'orders' },
      };
      try {
        const res = await fetch('https://exp.host/--/api/v2/push/' + (ticket ? 'getReceipts' : 'send'), {
          method: 'POST', headers: { 'Content-Type': 'application/json', ...(key && { Authorization: 'Bearer ' + key }) },
          body: JSON.stringify(payload), signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error();
        const { data } = await res.json();
        const reply = ticket ? data?.[ticket] : Array.isArray(data) ? data[0] : data;
        if (reply?.details?.error === 'DeviceNotRegistered') {
          await this.db.pushDevice.deleteMany({ where: { id: device.id } });
        } else if (reply?.status === 'ok' && ticket) {
          await this.db.pushJob.deleteMany({ where });
        } else if (reply?.status === 'ok' && reply.id) {
          await this.db.pushJob.updateMany({ where, data: {
            ticket: reply.id, attempts: 0, dueAt: new Date(Date.now() + 900000),
          } });
        } else throw new Error();
      } catch {
        if (attempts >= 4) {
          this.logger.warn('Push retry limit reached');
          await this.db.pushJob.deleteMany({ where });
        } else {
          await this.db.pushJob.updateMany({ where, data: { dueAt: new Date(Date.now() + 60000 * 2 ** attempts) } });
        }
      }
    }
  }
}
