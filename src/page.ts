import type { Run, State } from './store'

export interface PageModel {
  state: State
  opendivingUrl: string
  intervalMinutes: number
  nextRunAt: Date | null
  running: boolean
  mfaPending: boolean
  message?: string
}

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        character
      ] ?? character,
  )

const time = (iso: string | undefined | null) =>
  iso
    ? `<time datetime="${escapeHtml(iso)}">${escapeHtml(iso.replace('T', ' ').slice(0, 19))} UTC</time>`
    : '—'

function runRow(run: Run) {
  const outcomes = Object.entries(run.outcomes)
    .map(([outcome, count]) => `${count} ${outcome}`)
    .join(', ')
  const status = run.error
    ? `<span class="bad">${escapeHtml(run.error)}</span>`
    : run.finishedAt
      ? '<span class="good">OK</span>'
      : 'Running…'
  const refused = run.refused.length
    ? `<details><summary>${run.refused.length} refused</summary><ul>${run.refused
        .map((reason) => `<li>${escapeHtml(reason)}</li>`)
        .join('')}</ul></details>`
    : ''
  return `<tr><td>${time(run.startedAt)}</td><td>${run.trigger}</td><td class="num">${run.found}</td><td class="num">${run.uploaded}</td><td>${escapeHtml(outcomes) || '—'}${refused}</td><td>${status}</td></tr>`
}

export function renderPage(model: PageModel) {
  const { state } = model
  const synced = Object.values(state.synced).sort()
  const garmin = state.garminTokens
    ? '<span class="good">Connected</span>'
    : model.mfaPending
      ? '<span class="warn">Waiting for MFA code</span>'
      : '<span class="warn">Not connected — signs in on the next sync</span>'
  const mfaForm = model.mfaPending
    ? `<form method="post" action="/mfa" class="card">
        <label for="code">Garmin sent a verification code. Enter it to finish signing in.</label>
        <div class="row"><input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" required maxlength="32">
        <button type="submit">Verify</button></div>
      </form>`
    : ''
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${model.running ? '<meta http-equiv="refresh" content="5">' : ''}
<title>Garmin → OpenDiving</title>
<style>
:root { color-scheme: light dark; --bg: #f6f8fa; --fg: #1b2733; --muted: #5d6b78; --card: #fff; --line: #d8dee4; --accent: #0a6c9b; --good: #1f7a3f; --bad: #b42318; --warn: #9a6700; }
@media (prefers-color-scheme: dark) { :root { --bg: #0d1520; --fg: #e3eaf1; --muted: #93a3b3; --card: #142130; --line: #253447; --accent: #5bb6e3; --good: #5ccf85; --bad: #ff8a80; --warn: #e3b341; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 15px/1.5 system-ui, sans-serif; }
main { max-width: 960px; margin: 0 auto; padding: 24px 16px 48px; }
h1 { font-size: 1.4rem; margin: 0 0 16px; }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 16px; margin-bottom: 16px; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 6px 16px; margin: 0; }
dt { color: var(--muted); }
dd { margin: 0; overflow-wrap: anywhere; }
.row { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
input { font: inherit; padding: 6px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--fg); }
button { font: inherit; padding: 6px 14px; border: 0; border-radius: 6px; background: var(--accent); color: #fff; cursor: pointer; }
button:disabled { opacity: .5; cursor: default; }
.table { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { color: var(--muted); font-weight: 500; }
.num { text-align: right; font-variant-numeric: tabular-nums; }
.good { color: var(--good); } .bad { color: var(--bad); } .warn { color: var(--warn); }
.notice { border-color: var(--accent); }
a { color: var(--accent); }
</style>
</head>
<body>
<main>
<h1>Garmin → OpenDiving</h1>
${model.message ? `<p class="card notice" role="status">${escapeHtml(model.message)}</p>` : ''}
${mfaForm}
<section class="card">
  <dl>
    <dt>Garmin Connect</dt><dd>${garmin}</dd>
    <dt>OpenDiving</dt><dd><a href="${escapeHtml(model.opendivingUrl)}">${escapeHtml(model.opendivingUrl)}</a></dd>
    <dt>Dives synced</dt><dd>${synced.length}</dd>
    <dt>Last dive synced</dt><dd>${time(synced.at(-1))}</dd>
    <dt>Schedule</dt><dd>Every ${model.intervalMinutes} minutes</dd>
    <dt>Next run</dt><dd>${model.running ? 'Running now' : time(model.nextRunAt?.toISOString())}</dd>
  </dl>
  <form method="post" action="/sync" class="row"><button type="submit"${model.running ? ' disabled' : ''}>Sync now</button></form>
</section>
<section class="card">
  <h2 style="font-size:1.05rem;margin:0 0 8px">Recent runs</h2>
  ${
    state.runs.length
      ? `<div class="table"><table><thead><tr><th>Started</th><th>Trigger</th><th class="num">New on Garmin</th><th class="num">Uploaded</th><th>In OpenDiving</th><th>Result</th></tr></thead><tbody>${state.runs.map(runRow).join('')}</tbody></table></div>`
      : '<p>No runs yet.</p>'
  }
</section>
</main>
</body>
</html>`
}
