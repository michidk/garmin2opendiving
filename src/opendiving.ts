import type { Config } from './config'

export interface UploadFile {
  name: string
  bytes: Uint8Array
}

interface ImportResponse {
  members?: { name: string; refusal?: string | null }[]
  dives?: { outcome?: string }[]
}

export interface UploadResult {
  outcomes: Record<string, number>
  refused: string[]
}

export class OpenDivingError extends Error {
  constructor(
    readonly status: number,
    body: string,
  ) {
    super(`OpenDiving answered ${status}: ${body.slice(0, 300)}`)
  }
}

export function summarize(body: ImportResponse): UploadResult {
  const outcomes: Record<string, number> = {}
  for (const dive of body.dives ?? []) {
    const outcome = dive.outcome ?? 'unknown'
    outcomes[outcome] = (outcomes[outcome] ?? 0) + 1
  }
  const refused = (body.members ?? [])
    .filter((member) => member.refusal)
    .map((member) => `${member.name}: ${member.refusal}`)
  return { outcomes, refused }
}

/**
 * Imports the files in one request and applies them at once. OpenDiving reads Garmin's zips
 * itself and identifies a dive by its FIT bytes, so a file sent twice never duplicates a dive;
 * the Idempotency-Key additionally makes a retried request write nothing.
 */
export async function uploadDives(
  config: Config,
  files: UploadFile[],
  idempotencyKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<UploadResult> {
  const form = new FormData()
  for (const file of files) form.append('file', new Blob([file.bytes]), file.name)
  const response = await fetchImpl(`${config.OPENDIVING_URL}/api/v1/imports?apply=true`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.OPENDIVING_API_KEY}`,
      'Idempotency-Key': idempotencyKey,
    },
    body: form,
    signal: AbortSignal.timeout(10 * 60_000),
  })
  const text = await response.text()
  if (!response.ok) throw new OpenDivingError(response.status, text)
  return summarize(JSON.parse(text) as ImportResponse)
}
