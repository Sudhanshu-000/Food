import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import {
  UI_PLATFORMS,
  sduiQuerySchema,
  updateSduiConfigSchema,
  type UpdateSduiConfigInput,
} from '@ghar-ka-khana/shared-types';
import {
  CurrentUser,
  Roles,
  ZodValidationPipe,
  type GatewayUser,
} from '@ghar-ka-khana/service-kit';
import { UiConfigService } from './ui-config.service';

const publishSchema = z.object({ platform: z.enum(UI_PLATFORMS) }).merge(updateSduiConfigSchema);
const listQuerySchema = z.object({ platform: z.enum(UI_PLATFORMS).optional() });
const configIdParamSchema = z.object({ configId: z.string().uuid() });

@Controller('ui-config')
export class UiConfigController {
  constructor(private readonly configs: UiConfigService) {}

  /** Public endpoint consumed by Android, iOS and Web clients at launch. */
  @Get()
  getActive(@Query(new ZodValidationPipe(sduiQuerySchema)) query: z.infer<typeof sduiQuerySchema>) {
    return this.configs.getActive(query.platform, query.appVersion);
  }
}

@Controller('admin/ui-configs')
@Roles('ADMIN', 'SUPER_ADMIN')
export class AdminUiConfigController {
  constructor(private readonly configs: UiConfigService) {}

  @Get()
  list(@Query(new ZodValidationPipe(listQuerySchema)) query: z.infer<typeof listQuerySchema>) {
    return this.configs.list(query.platform);
  }

  @Post()
  publish(
    @CurrentUser() admin: GatewayUser,
    @Body(new ZodValidationPipe(publishSchema)) input: z.infer<typeof publishSchema> & UpdateSduiConfigInput,
  ) {
    return this.configs.publish(admin.id, input);
  }

  @Post(':configId/activate')
  activate(@CurrentUser() admin: GatewayUser, @Param(new ZodValidationPipe(configIdParamSchema)) params: { configId: string }) {
    return this.configs.activate(admin.id, params.configId);
  }
}
