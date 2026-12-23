import { createHash } from 'node:crypto'
import type { Config } from './config'
import type { Garmin } from './garmin'
import { type UploadFile, uploadDives } from './opendiving'
import type { Run, Store } from './store'

// OpenDiving allows ten imports per hour per account, so a backfill sends dives in batches
// rather than one request each. A batch that hits the limit is retried on the next run.
const BATCH_SIZE = 20

export function batches<T>(items: T[], size: number): T[][] {
  const result: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size))
  }
  return result
}

/** The same dives always get the same key, so a retried upload writes nothing twice. */
export function idempotencyKey(activityIds: string[]) {
  const digest = createHash('sha256').update(activityIds.join(',')).digest('hex')
  return `garmin2opendiving-${digest}`
}

export function createSync(
  config: Config,
  store: Store,
  garmin: Garmin,
  upload: typeof uploadDives = uploadDives,
) {
  // Every state change goes through this chain, so a sync and an MFA submission never
  // overwrite each other's state file.
  let queue: Promise<unknown> = Promise.resolve()
  let running = false

  function serialize<T>(task: () => Promise<T>): Promise<T> {
    const result = queue.then(task)
    queue = result.catch(() => undefined)
    return result
  }

  async function execute(trigger: Run['trigger']) {
    running = true
    const state = await store.load()
    const run: Run = {
      trigger,
      startedAt: new Date().toISOString(),
      found: 0,
      uploaded: 0,
      outcomes: {},
      refused: [],
    }
    state.runs.unshift(run)
    try {
      const client = await garmin.connect(state)
      const since = config.SYNC_SINCE ? Date.parse(config.SYNC_SINCE) : 0
      const dives = await garmin.listNewDives(client, state, since)
      run.found = dives.length
      for (const batch of batches(dives, BATCH_SIZE)) {
        const files: UploadFile[] = []
        const ids: string[] = []
        for (const dive of batch) {
          try {
            files.push({
              name: `${dive.id}.zip`,
              bytes: await garmin.downloadOriginal(client, dive.id),
            })
            ids.push(dive.id)
          } catch (error) {
            // Activities entered by hand have no original file; skip them for good instead
            // of failing every run on the same 404.
            if (!(error instanceof Error && error.message.includes('ERROR: (404)')))
              throw error
            state.synced[dive.id] = new Date().toISOString()
            run.refused.push(`${dive.id}: Garmin has no original file for this activity`)
          }
        }
        if (ids.length === 0) {
          await store.save(state)
          continue
        }
        const result = await upload(config, files, idempotencyKey(ids))
        const now = new Date().toISOString()
        for (const id of ids) state.synced[id] = now
        run.uploaded += ids.length
        for (const [outcome, count] of Object.entries(result.outcomes)) {
          run.outcomes[outcome] = (run.outcomes[outcome] ?? 0) + count
        }
        run.refused.push(...result.refused)
        await store.save(state)
      }
      garmin.saveTokens(client, state)
    } catch (error) {
      run.error = error instanceof Error ? error.message : String(error)
      // The stored session was rejected even after a refresh: sign in again next time.
      if (run.error.includes('ERROR: (401)')) delete state.garminTokens
      console.error(`Sync failed: ${run.error}`)
    } finally {
      run.finishedAt = new Date().toISOString()
      await store.save(state)
      running = false
    }
    return run
  }

  return {
    run: (trigger: Run['trigger']) => serialize(() => execute(trigger)),
    completeMfa: (code: string) =>
      serialize(async () => {
        const state = await store.load()
        await garmin.completeMfa(state, code)
        await store.save(state)
      }),
    isRunning: () => running,
  }
}

export type Sync = ReturnType<typeof createSync>
