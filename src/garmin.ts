import { GarminConnect } from 'garmin-connect-2fa'
import type { Config } from './config'
import type { State } from './store'

// garmin-connect-2fa takes no AbortSignal, so a bounded axios timeout is what keeps a
// silent Garmin endpoint from hanging a sync forever.
const REQUEST_TIMEOUT_MS = 30_000
const PAGE_SIZE = 50
const MFA_TTL_MS = 5 * 60_000

type Client = GarminConnect & {
  client: {
    client: { defaults: { timeout: number } }
    lastSigninParams?: Record<string, unknown>
    lastCsrfToken?: string
  }
  // Added by garmin-connect-2fa at runtime but missing from its type declarations.
  verifyMFA(
    code: string,
    signinParams: Record<string, unknown>,
    csrfToken: string,
  ): Promise<unknown>
}

export interface DiveActivity {
  id: string
  name: string | null
  /** UTC start, ISO 8601. */
  start: string
}

interface ConnectActivity {
  activityId: number
  activityName?: string | null
  startTimeGMT?: string
  activityType?: { typeKey?: string }
}

/** Garmin files every dive mode (single gas, multi gas, gauge, apnea, CCR) as `*_diving`. */
export function isDive(activity: ConnectActivity) {
  const key = activity.activityType?.typeKey ?? ''
  return key === 'diving' || key.endsWith('_diving')
}

/** Connect's `startTimeGMT` is "YYYY-MM-DD HH:MM:SS" in UTC without a zone marker. */
export function toIsoUtc(startTimeGMT: string | undefined) {
  return startTimeGMT ? `${startTimeGMT.replace(' ', 'T')}Z` : ''
}

export class GarminLoginRequired extends Error {}

export function createGarmin(config: Config) {
  let pendingMfa: { client: Client; expiresAt: number } | null = null

  function newClient(withCredentials: boolean) {
    const client = new GarminConnect(
      withCredentials
        ? { username: config.GARMIN_EMAIL, password: config.GARMIN_PASSWORD }
        : { username: '', password: '' },
      config.GARMIN_DOMAIN,
    ) as Client
    client.client.client.defaults.timeout = REQUEST_TIMEOUT_MS
    return client
  }

  function saveTokens(client: Client, state: State) {
    const { oauth1, oauth2 } = client.exportToken()
    state.garminTokens = { oauth1, oauth2 }
  }

  /** A client signed in with the stored tokens, after signing in with the configured password if there are none. */
  async function connect(state: State): Promise<Client> {
    if (state.garminTokens) {
      const client = newClient(false)
      client.loadToken(
        state.garminTokens.oauth1 as never,
        state.garminTokens.oauth2 as never,
      )
      return client
    }
    if (pendingMfa && pendingMfa.expiresAt > Date.now()) {
      throw new GarminLoginRequired(
        'Garmin is waiting for the MFA code; enter it on the status page',
      )
    }
    const client = newClient(true)
    try {
      await client.login()
    } catch (error) {
      if (!(error instanceof Error && error.message.includes('MFA_REQUIRED_SESSION')))
        throw error
      pendingMfa = { client, expiresAt: Date.now() + MFA_TTL_MS }
      throw new GarminLoginRequired(
        'Garmin asked for an MFA code; enter it on the status page',
      )
    }
    saveTokens(client, state)
    return client
  }

  async function completeMfa(state: State, code: string) {
    const pending = pendingMfa
    if (!pending || pending.expiresAt <= Date.now()) {
      pendingMfa = null
      throw new Error('The MFA challenge expired; run a sync to request a new code')
    }
    const { lastSigninParams, lastCsrfToken } = pending.client.client
    if (!lastSigninParams || !lastCsrfToken)
      throw new Error('Garmin left no MFA session to resume')
    await pending.client.verifyMFA(code.trim(), lastSigninParams, lastCsrfToken)
    pendingMfa = null
    saveTokens(pending.client, state)
  }

  /** Dive activities newer than `since` (epoch ms) that are not in `synced`, oldest first. */
  async function listNewDives(client: Client, state: State, since: number) {
    const dives: DiveActivity[] = []
    for (let start = 0; ; start += PAGE_SIZE) {
      const page = (await client.getActivities(
        start,
        PAGE_SIZE,
        'diving' as never,
      )) as unknown as ConnectActivity[]
      let reachedSince = false
      for (const activity of page) {
        const startIso = toIsoUtc(activity.startTimeGMT)
        if (startIso && Date.parse(startIso) < since) {
          reachedSince = true
          continue
        }
        const id = String(activity.activityId)
        if (!isDive(activity) || state.synced[id]) continue
        dives.push({ id, name: activity.activityName ?? null, start: startIso })
      }
      if (reachedSince || page.length < PAGE_SIZE) break
    }
    return dives.reverse()
  }

  /** The original upload as Garmin keeps it: a zip holding the watch's FIT file. */
  async function downloadOriginal(client: Client, activityId: string) {
    const bytes = await client.client.get<ArrayBuffer>(
      `https://connectapi.${config.GARMIN_DOMAIN}/download-service/files/activity/${activityId}`,
      { responseType: 'arraybuffer' },
    )
    return new Uint8Array(bytes)
  }

  return {
    connect,
    completeMfa,
    listNewDives,
    downloadOriginal,
    saveTokens,
    mfaPending: () => Boolean(pendingMfa && pendingMfa.expiresAt > Date.now()),
  }
}

export type Garmin = ReturnType<typeof createGarmin>
