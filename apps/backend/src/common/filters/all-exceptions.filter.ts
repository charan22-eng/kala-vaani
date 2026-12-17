import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Prisma } from '@artisan/database';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] | object = 'Internal server error';
    let errorName = 'InternalServerError';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'object' && res !== null) {
        const resObj = res as Record<string, unknown>;
        message = (resObj.message as string | string[]) || exception.message;
        errorName = (resObj.error as string) || exception.name;
      } else {
        message = res;
        errorName = exception.name;
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      // Prisma error code mapping
      switch (exception.code) {
        case 'P2002': {
          status = HttpStatus.CONFLICT;
          message = 'Record already exists';
          errorName = 'Conflict';
          break;
        }
        case 'P2025': {
          status = HttpStatus.NOT_FOUND;
          message = 'Record not found';
          errorName = 'NotFound';
          break;
        }
        case 'P2003': {
          status = HttpStatus.BAD_REQUEST;
          message = 'Foreign key constraint failed';
          errorName = 'BadRequest';
          break;
        }
        default:
          status = HttpStatus.INTERNAL_SERVER_ERROR;
      }
    }

    if (status >= 500) {
      errorName = status === 503 ? 'ServiceUnavailable' : 'InternalServerError';
      message = status === 503 ? 'Service unavailable' : 'Internal server error';
    }
    const requestId = response.getHeader('X-Request-Id');
    const errorResponse = {
      requestId,
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.path,
      method: request.method,
      error: errorName,
      message,
    };

    const summary = [requestId, request.method, request.route?.path || 'unmatched', status].join(' ');
    if (status >= 500) this.logger.error(summary);
    else this.logger.warn(summary);

    response.status(status).json(errorResponse);
  }
}
