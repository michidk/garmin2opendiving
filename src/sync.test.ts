import { describe, expect, test } from 'bun:test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from './config'
import { type DiveActivity, type Garmin, isDive, toIsoUtc } from './garmin'
import { summarize, type uploadDives } from './opendiving'
import { createStore } from './store'
import { batches, createSync, idempotencyKey } from './sync'

const config = loadConfig({
  OPENDIVING_URL: 'https://dive.example/',
  OPENDIVING_API_KEY: 'odk_test',
  GARMIN_EMAIL: 'diver@example.com',
  GARMIN_PASSWORD: 'secret',
  SYNC_SINCE: '',
})

function fakeGarmin(dives: DiveActivity[]): Garmin {
  return {
    connect: async (state) => {
      state.garminTokens ??= { oauth1: {}, oauth2: {} }
      return {} as never
    },
    completeMfa: async () => {},
    listNewDives: async (_client, state) =>
      dives.filter((dive) => !state.synced[dive.id]),
    downloadOriginal: async (_client, id) => new TextEncoder().encode(id),
    saveTokens: () => {},
    mfaPending: () => false,
  }
}

describe('helpers', () => {
  test('config trims the trailing slash and ignores empty variables', () => {
    expect(config.OPENDIVING_URL).toBe('https://dive.example')
    expect(config.SYNC_SINCE).toBeUndefined()
    expect(config.SYNC_INTERVAL_MINUTES).toBe(30)
  })

  test('recognises every Garmin dive mode', () => {
    expect(isDive({ activityId: 1, activityType: { typeKey: 'multi_gas_diving' } })).toBe(
      true,
    )
    expect(
      isDive({ activityId: 1, activityType: { typeKey: 'open_water_swimming' } }),
    ).toBe(false)
  })

  test('reads Connect GMT start times as UTC', () => {
    expect(toIsoUtc('2026-07-01 09:30:00')).toBe('2026-07-01T09:30:00Z')
  })

  test('batches and keys are stable', () => {
    expect(batches([1, 2, 3], 2)).toEqual([[1, 2], [3]])
    expect(idempotencyKey(['1', '2'])).toBe(idempotencyKey(['1', '2']))
    expect(idempotencyKey(['1', '2']).length).toBeLessThanOrEqual(255)
  })

  test('summarises the import response', () => {
    expect(
      summarize({
        dives: [{ outcome: 'new' }, { outcome: 'new' }, { outcome: 'unchanged' }],
        members: [
          { name: 'a.fit', refusal: null },
          { name: 'b.fit', refusal: 'unreadable' },
        ],
      }),
    ).toEqual({ outcomes: { new: 2, unchanged: 1 }, refused: ['b.fit: unreadable'] })
  })
})

describe('sync', () => {
  const dives = [
    { id: '10', name: 'Reef', start: '2026-07-01T09:30:00Z' },
    { id: '11', name: 'Wreck', start: '2026-07-01T12:00:00Z' },
  ]

  test('uploads new dives once and records the run', async () => {
    const store = createStore(await mkdtemp(join(tmpdir(), 'g2o-')))
    const uploads: string[][] = []
    const upload: typeof uploadDives = async (_config, files) => {
      uploads.push(files.map((file) => file.name))
      return { outcomes: { new: files.length }, refused: [] }
    }
    const sync = createSync(config, store, fakeGarmin(dives), upload)

    const first = await sync.run('manual')
    expect(first).toMatchObject({ found: 2, uploaded: 2, outcomes: { new: 2 } })
    expect(first.error).toBeUndefined()

    const second = await sync.run('schedule')
    expect(second).toMatchObject({ found: 0, uploaded: 0 })
    expect(uploads).toEqual([['10.zip', '11.zip']])

    const state = await store.load()
    expect(Object.keys(state.synced)).toEqual(['10', '11'])
    expect(state.runs).toHaveLength(2)
  })

  test('an activity without an original file is skipped, not retried forever', async () => {
    const store = createStore(await mkdtemp(join(tmpdir(), 'g2o-')))
    const garmin = fakeGarmin(dives)
    garmin.downloadOriginal = async (_client, id) => {
      if (id === '10') throw new Error('ERROR: (404), Not Found, {}')
      return new TextEncoder().encode(id)
    }
    const uploads: string[][] = []
    const upload: typeof uploadDives = async (_config, files) => {
      uploads.push(files.map((file) => file.name))
      return { outcomes: { new: files.length }, refused: [] }
    }
    const sync = createSync(config, store, garmin, upload)

    const run = await sync.run('schedule')
    expect(run.error).toBeUndefined()
    expect(run).toMatchObject({ found: 2, uploaded: 1 })
    expect(run.refused).toHaveLength(1)
    expect(uploads).toEqual([['11.zip']])
    expect(await sync.run('schedule')).toMatchObject({ found: 0 })
  })

  test('a failed upload is recorded and retried on the next run', async () => {
    const store = createStore(await mkdtemp(join(tmpdir(), 'g2o-')))
    let fail = true
    const upload: typeof uploadDives = async (_config, files) => {
      if (fail) throw new Error('OpenDiving answered 429: slow down')
      return { outcomes: { new: files.length }, refused: [] }
    }
    const sync = createSync(config, store, fakeGarmin(dives), upload)

    expect((await sync.run('schedule')).error).toContain('429')
    fail = false
    expect(await sync.run('schedule')).toMatchObject({ uploaded: 2 })
  })
})
