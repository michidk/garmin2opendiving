import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export interface Run {
  trigger: 'schedule' | 'manual'
  startedAt: string
  finishedAt?: string
  /** Garmin dive activities that were not uploaded yet. */
  found: number
  uploaded: number
  /** OpenDiving's verdict per dive: new, modified, unchanged or skipped. */
  outcomes: Record<string, number>
  /** Files OpenDiving refused, with its reason. */
  refused: string[]
  error?: string
}

export interface State {
  garminTokens?: { oauth1: unknown; oauth2: unknown }
  /** Garmin activity ID → when its FIT was accepted by OpenDiving. */
  synced: Record<string, string>
  runs: Run[]
}

const MAX_RUNS = 50

export function createStore(dataDir: string) {
  const path = join(dataDir, 'state.json')

  async function load(): Promise<State> {
    try {
      return JSON.parse(await readFile(path, 'utf8')) as State
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT')
        return { synced: {}, runs: [] }
      throw error
    }
  }

  async function save(state: State) {
    state.runs = state.runs.slice(0, MAX_RUNS)
    await mkdir(dataDir, { recursive: true })
    // Write then rename, so a crash mid-write never leaves a truncated state behind.
    const temporary = `${path}.tmp`
    await writeFile(temporary, JSON.stringify(state, null, 2), { mode: 0o600 })
    await chmod(temporary, 0o600)
    await rename(temporary, path)
  }

  return { load, save }
}

export type Store = ReturnType<typeof createStore>
