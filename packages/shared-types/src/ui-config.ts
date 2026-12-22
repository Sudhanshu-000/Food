import { z } from 'zod';
import { UI_PLATFORMS, type UIPlatform } from './enums';

const hexColorSchema = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'Use a hex colour like #F97316');

export const uiThemeSchema = z.object({
  primaryColor: hexColorSchema,
  secondaryColor: hexColorSchema,
  accentColor: hexColorSchema.optional(),
  backgroundColor: hexColorSchema.default('#FFFFFF'),
  surfaceColor: hexColorSchema.optional(),
  textColor: hexColorSchema.default('#111827'),
  mutedTextColor: hexColorSchema.optional(),
  successColor: hexColorSchema.optional(),
  errorColor: hexColorSchema.optional(),
  fontFamily: z.string().max(80).optional(),
  borderRadius: z.number().min(0).max(40).optional(),
});
export type UITheme = z.infer<typeof uiThemeSchema>;

/** Actions a banner/tile can trigger inside Android, iOS and Web clients. */
export const uiActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('NONE') }),
  z.object({ type: z.literal('CATEGORY'), category: z.string().min(1).max(50) }),
  z.object({ type: z.literal('SELLER'), sellerId: z.string().uuid() }),
  z.object({ type: z.literal('DISH'), dishId: z.string().uuid() }),
  z.object({ type: z.literal('SEARCH'), query: z.string().min(1).max(80) }),
  z.object({ type: z.literal('CUSTOM_MEAL') }),
  z.object({ type: z.literal('URL'), url: z.string().url() }),
  z.object({ type: z.literal('SCREEN'), screen: z.string().min(1).max(50) }),
]);
export type UIAction = z.infer<typeof uiActionSchema>;

export const uiBannerSchema = z.object({
  id: z.string().min(1).max(60),
  imageUrl: z.string().url(),
  title: z.string().max(120).optional(),
  subtitle: z.string().max(200).optional(),
  ctaText: z.string().max(40).optional(),
  action: uiActionSchema.default({ type: 'NONE' }),
  order: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
  /** Optional platform restriction within the config. */
  platforms: z.array(z.enum(UI_PLATFORMS)).optional(),
});
export type UIBanner = z.infer<typeof uiBannerSchema>;

export const uiCategorySchema = z.object({
  id: z.string().min(1).max(60),
  name: z.string().min(1).max(60),
  imageUrl: z.string().url().optional(),
  icon: z.string().max(60).optional(),
  order: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});
export type UICategory = z.infer<typeof uiCategorySchema>;

export const uiAnnouncementSchema = z.object({
  text: z.string().max(240),
  isActive: z.boolean().default(true),
  backgroundColor: hexColorSchema.optional(),
  textColor: hexColorSchema.optional(),
});
export type UIAnnouncement = z.infer<typeof uiAnnouncementSchema>;

/** Known section keys the clients know how to render. */
export const UI_SECTION_KEYS = [
  'announcement',
  'search',
  'banners',
  'featuredCategories',
  'nearbyKitchens',
  'customMealCta',
  'trendingDishes',
  'offers',
  'reorder',
] as const;
export type UISectionKey = (typeof UI_SECTION_KEYS)[number];

export const uiSectionSchema = z.object({
  key: z.enum(UI_SECTION_KEYS),
  title: z.string().max(80).optional(),
  visible: z.boolean().default(true),
  order: z.number().int().min(0).default(0),
  props: z.record(z.unknown()).optional(),
});
export type UISection = z.infer<typeof uiSectionSchema>;

export const sduiConfigPayloadSchema = z.object({
  theme: uiThemeSchema,
  banners: z.array(uiBannerSchema).max(20).default([]),
  featuredCategories: z.array(uiCategorySchema).max(30).default([]),
  announcement: uiAnnouncementSchema.optional(),
  sections: z.array(uiSectionSchema).max(20).default([]),
  homeLayout: z.unknown().optional(),
  minAppVersion: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/, 'Use semantic version x.y.z')
    .optional(),
});
export type SduiConfigPayload = z.infer<typeof sduiConfigPayloadSchema>;

export const updateSduiConfigSchema = sduiConfigPayloadSchema;
export type UpdateSduiConfigInput = z.infer<typeof updateSduiConfigSchema>;

export const sduiQuerySchema = z.object({
  platform: z.enum(UI_PLATFORMS),
  /** App version for minAppVersion gating (optional). */
  appVersion: z.string().regex(/^\d+\.\d+\.\d+$/).optional(),
});

/** Response returned by GET /ui-config — always includes the active config. */
export interface SduiConfigResponse {
  platform: UIPlatform;
  version: number;
  /** ETag-friendly hash; clients cache by this value. */
  checksum: string;
  updatedAt: string;
  theme: UITheme;
  banners: UIBanner[];
  featuredCategories: UICategory[];
  announcement: UIAnnouncement | null;
  sections: UISection[];
  homeLayout?: unknown;
  minAppVersion?: string | null;
  /** True when the caller's appVersion is below minAppVersion. */
  forceUpdate?: boolean;
}

/** Safe built-in defaults used if the DB has no active config for a platform. */
export const DEFAULT_SDUI_THEME: UITheme = {
  primaryColor: '#E25822',
  secondaryColor: '#2F6B3C',
  backgroundColor: '#FFFFFF',
  textColor: '#111827',
};

export function defaultSduiConfig(platform: UIPlatform): Omit<SduiConfigResponse, 'checksum' | 'updatedAt'> {
  return {
    platform,
    version: 0,
    theme: DEFAULT_SDUI_THEME,
    banners: [],
    featuredCategories: [],
    announcement: null,
    sections: [
      { key: 'search', visible: true, order: 0 },
      { key: 'banners', visible: true, order: 1 },
      { key: 'featuredCategories', visible: true, order: 2 },
      { key: 'nearbyKitchens', visible: true, order: 3, title: 'Home kitchens near you' },
      { key: 'customMealCta', visible: true, order: 4 },
    ],
    minAppVersion: null,
  };
}
