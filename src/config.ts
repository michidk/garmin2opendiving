import { z } from 'zod'

const schema = z.object({
  // The OpenDiving instance's public origin; the API is served under /api/v1 on it.
  OPENDIVING_URL: z.url().transform((url) => url.replace(/\/+$/, '')),
  // Created in OpenDiving under Settings → API keys with the import:write and files:write scopes.
  OPENDIVING_API_KEY: z.string().startsWith('odk_'),
  GARMIN_EMAIL: z.email(),
  GARMIN_PASSWORD: z.string().min(1),
  GARMIN_DOMAIN: z.enum(['garmin.com', 'garmin.cn']).default('garmin.com'),
  SYNC_INTERVAL_MINUTES: z.coerce.number().positive().default(30),
  // Dives that started before this date are never uploaded.
  SYNC_SINCE: z.iso.date().optional(),
  DATA_DIR: z.string().default('./data'),
  PORT: z.coerce.number().int().positive().default(3000),
})

export type Config = z.infer<typeof schema>

export function loadConfig(
  env: Record<string, string | undefined> = process.env,
): Config {
  // Compose passes unset variables as empty strings; treat those as absent so defaults apply.
  const present = Object.fromEntries(
    Object.entries(env).filter(([, value]) => value !== ''),
  )
  return schema.parse(present)
}
