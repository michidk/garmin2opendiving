import { loadConfig } from './config'
import { createGarmin } from './garmin'
import { renderPage } from './page'
import { createStore } from './store'
import { createSync } from './sync'

const config = loadConfig()
const store = createStore(config.DATA_DIR)
const garmin = createGarmin(config)
const sync = createSync(config, store, garmin)

const intervalMs = config.SYNC_INTERVAL_MINUTES * 60_000
let nextRunAt: Date | null = null

async function scheduledRun() {
  nextRunAt = null
  await sync
    .run('schedule')
    .catch((error) => console.error('Scheduled sync crashed', error))
  nextRunAt = new Date(Date.now() + intervalMs)
  setTimeout(scheduledRun, intervalMs)
}

// Hodor's session cookie rides along on any form post, so refuse posts from other sites.
const crossSite = (request: Request) => {
  const site = request.headers.get('Sec-Fetch-Site')
  return site !== null && site !== 'same-origin' && site !== 'none'
}
const forbidden = () => new Response('Cross-site request refused', { status: 403 })

const runManually = () =>
  void sync.run('manual').catch((error) => console.error('Manual sync crashed', error))

const redirect = (message: string) =>
  new Response(null, {
    status: 303,
    headers: { Location: `/?message=${encodeURIComponent(message)}` },
  })

Bun.serve({
  port: config.PORT,
  routes: {
    '/healthz': new Response('ok'),
    '/': {
      GET: async (request) => {
        const html = renderPage({
          state: await store.load(),
          opendivingUrl: config.OPENDIVING_URL,
          intervalMinutes: config.SYNC_INTERVAL_MINUTES,
          nextRunAt,
          running: sync.isRunning(),
          mfaPending: garmin.mfaPending(),
          message: new URL(request.url).searchParams.get('message') ?? undefined,
        })
        return new Response(html, {
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        })
      },
    },
    '/sync': {
      POST: (request) => {
        if (crossSite(request)) return forbidden()
        if (sync.isRunning()) return redirect('A sync is already running.')
        runManually()
        return redirect('Sync started.')
      },
    },
    '/mfa': {
      POST: async (request) => {
        if (crossSite(request)) return forbidden()
        const code = String((await request.formData()).get('code') ?? '').trim()
        if (!code || code.length > 32) return redirect('Enter the code Garmin sent you.')
        try {
          await sync.completeMfa(code)
        } catch (error) {
          return redirect(error instanceof Error ? error.message : String(error))
        }
        runManually()
        return redirect('Signed in to Garmin. Sync started.')
      },
    },
  },
  fetch: () => new Response('Not found', { status: 404 }),
})

console.log(
  `garmin2opendiving listening on :${config.PORT}, syncing every ${config.SYNC_INTERVAL_MINUTES} min`,
)
void scheduledRun()
