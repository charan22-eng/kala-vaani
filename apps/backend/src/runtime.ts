import { INestApplication, ValidationPipe } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

export function runtimeOptions(env: NodeJS.ProcessEnv) {
  const production = env.NODE_ENV === 'production';
  const origins = (env.CORS_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean);
  for (const origin of origins) {
    let valid = false;
    try {
      const parsed = new URL(origin);
      valid = parsed.origin === origin &&
        (parsed.protocol === 'https:' || (!production && parsed.protocol === 'http:'));
    } catch { /* Report the setting without printing its contents. */ }
    if (!valid) throw Error('Invalid CORS_ORIGINS entry');
  }
  return {
    origin: origins.length ? origins : !production,
    docs: env.ENABLE_SWAGGER === 'true' || (!production && env.ENABLE_SWAGGER !== 'false'),
    prefix: env.API_PREFIX || 'api/v1',
  };
}

export function configureApi(app: INestApplication, env: NodeJS.ProcessEnv) {
  const options = runtimeOptions(env);
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Request-Id', randomUUID());
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.enableCors({
    origin: options.origin,
    exposedHeaders: ['X-Request-Id'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  app.setGlobalPrefix(options.prefix);
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true, forbidNonWhitelisted: true, transform: true,
    transformOptions: { enableImplicitConversion: true },
  }));
  return options;
}
