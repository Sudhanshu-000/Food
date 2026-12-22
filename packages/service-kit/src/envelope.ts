import {
  ArgumentsHost,
  CallHandler,
  Catch,
  ExceptionFilter,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Prisma } from '@ghar-ka-khana/database';
import { ERROR_CODES, GATEWAY_HEADERS } from '@ghar-ka-khana/shared-types';
import { Observable, map } from 'rxjs';
import { NODE_ENV } from './config';

interface MinimalRequest {
  headers: Record<string, string | string[] | undefined>;
  method?: string;
  url?: string;
}

interface MinimalResponse {
  status(code: number): { json(body: unknown): void };
}

export function errorCodeForStatus(status: number): string {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return ERROR_CODES.VALIDATION_ERROR;
    case HttpStatus.UNAUTHORIZED:
      return ERROR_CODES.UNAUTHORIZED;
    case HttpStatus.FORBIDDEN:
      return ERROR_CODES.FORBIDDEN;
    case HttpStatus.NOT_FOUND:
      return ERROR_CODES.NOT_FOUND;
    case HttpStatus.CONFLICT:
      return ERROR_CODES.CONFLICT;
    case HttpStatus.TOO_MANY_REQUESTS:
      return ERROR_CODES.RATE_LIMITED;
    default:
      return status >= 500 ? ERROR_CODES.INTERNAL_ERROR : ERROR_CODES.VALIDATION_ERROR;
  }
}

/** Typed exception helper so every service emits the same error envelope. */
export class ApiException extends HttpException {
  constructor(status: number, code: string, message: string, details?: unknown) {
    super({ code, message, details }, status);
  }

  static badRequest(code: string, message: string, details?: unknown): ApiException {
    return new ApiException(HttpStatus.BAD_REQUEST, code, message, details);
  }

  static unauthorized(code: string, message: string, details?: unknown): ApiException {
    return new ApiException(HttpStatus.UNAUTHORIZED, code, message, details);
  }

  static forbidden(code: string, message: string, details?: unknown): ApiException {
    return new ApiException(HttpStatus.FORBIDDEN, code, message, details);
  }

  static notFound(code: string, message: string, details?: unknown): ApiException {
    return new ApiException(HttpStatus.NOT_FOUND, code, message, details);
  }

  static conflict(code: string, message: string, details?: unknown): ApiException {
    return new ApiException(HttpStatus.CONFLICT, code, message, details);
  }

  static unprocessable(code: string, message: string, details?: unknown): ApiException {
    return new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, code, message, details);
  }

  static internal(message = 'Something went wrong'): ApiException {
    return new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, ERROR_CODES.INTERNAL_ERROR, message);
  }
}

function requestIdOf(req: MinimalRequest): string | undefined {
  const raw = req.headers[GATEWAY_HEADERS.REQUEST_ID.toLowerCase()];
  return Array.isArray(raw) ? raw[0] : raw;
}

/** Wraps every successful HTTP handler result in `{ success: true, data }`. */
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    return next.handle().pipe(
      map((data: unknown) => {
        if (
          data &&
          typeof data === 'object' &&
          'success' in data &&
          'data' in data &&
          typeof (data as { success?: unknown }).success === 'boolean'
        ) {
          return data;
        }
        return { success: true, data: data ?? null };
      }),
    );
  }
}

/** Global exception filter: maps HttpException + Prisma errors to ApiErrorBody. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') throw exception;
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<MinimalRequest>();
    const res = ctx.getResponse<MinimalResponse>();
    const requestId = requestIdOf(req);

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: string = ERROR_CODES.INTERNAL_ERROR;
    let message = 'Something went wrong';
    let details: unknown;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = errorCodeForStatus(status);
      const response = exception.getResponse();
      if (typeof response === 'string') {
        message = response;
      } else if (response && typeof response === 'object') {
        const body = response as Record<string, unknown>;
        if (typeof body.code === 'string') code = body.code;
        if (typeof body.message === 'string') {
          message = body.message;
        } else if (Array.isArray(body.message)) {
          message = 'Validation failed';
          details = body.message;
        }
        if (body.details !== undefined) details = body.details;
        else if (body.errors !== undefined) details = body.errors;
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        code = ERROR_CODES.CONFLICT;
        message = 'A record with these details already exists';
        details = { target: exception.meta?.target };
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        code = ERROR_CODES.NOT_FOUND;
        message = 'Record not found';
      } else if (exception.code === 'P2003') {
        status = HttpStatus.CONFLICT;
        code = ERROR_CODES.CONFLICT;
        message = 'Related record constraint failed';
      } else {
        status = HttpStatus.BAD_REQUEST;
        code = ERROR_CODES.VALIDATION_ERROR;
        message = 'Database request failed';
        details = { prismaCode: exception.code };
      }
    } else if (exception instanceof Prisma.PrismaClientValidationError) {
      status = HttpStatus.BAD_REQUEST;
      code = ERROR_CODES.VALIDATION_ERROR;
      message = 'Invalid database request payload';
    }

    if (status >= 500) {
      const error = exception instanceof Error ? exception : new Error(String(exception));
      this.logger.error(
        `${req.method ?? ''} ${req.url ?? ''} -> ${status} ${code}: ${error.message}`,
        error.stack,
      );
      if (NODE_ENV() === 'production' && !(exception instanceof HttpException)) {
        details = undefined;
      }
    }

    res.status(status).json({
      success: false,
      error: { code, message, ...(details !== undefined ? { details } : {}) },
      ...(requestId ? { requestId } : {}),
    });
  }
}
