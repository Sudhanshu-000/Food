import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import type { ZodType, ZodTypeDef } from 'zod';

@Injectable()
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T, ZodTypeDef, unknown>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        details: result.error.flatten(),
      });
    }
    return result.data;
  }
}

export function validateWithSchema<T>(
  schema: ZodType<T, ZodTypeDef, unknown>,
  value: unknown,
): T {
  return new ZodValidationPipe(schema).transform(value);
}
