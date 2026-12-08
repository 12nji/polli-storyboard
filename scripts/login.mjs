#!/usr/bin/env node
// Sign in to Pollinations from the terminal (device flow) and store the key,
// so story.mjs never has to ask anyone to paste an sk_ key.
//
//   node scripts/login.mjs               # opens the approval page and waits
//   node scripts/login.mjs --no-browser  # prints the URL only

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { execFile } from 'node:child_process'
import { credentialsPath } from './auth.mjs'

const ENTER = process.env.POLLINATIONS_ENTER_URL || 'https://enter.pollinations.ai'
const GEN = process.env.POLLINATIONS_BASE_URL || 'https://gen.pollinations.ai'
const CLIENT_ID = process.env.POLLINATIONS_CLIENT_ID || 'pk_VZF38YW4tQX36SEn'
const SCOPE = 'generate profile usage'
const noBrowser = process.argv.includes('--no-browser')

const say = (s) => process.stderr.write(s + '\n')

function openBrowser(url) {
  if (noBrowser) return
  const win = process.platform === 'win32'
  const cmd = win ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open'
  const argv = win ? ['/c', 'start', '', url] : [url]
  execFile(cmd, argv, () => {})
}

async function post(path, body) {
  const res = await fetch(ENTER + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await res.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {}
  return { ok: res.ok, status: res.status, json, text }
}

const start = await post('/api/device/code', { client_id: CLIENT_ID, scope: SCOPE })
if (!start.ok || !start.json || !start.json.device_code) {
  say('Could not start the login: ' + start.status + ' ' + start.text.slice(0, 200))
  say('Fallback: set POLLINATIONS_API_KEY, or pass --key sk_... to the script.')
  process.exit(1)
}

const deviceCode = start.json.device_code
const userCode = start.json.user_code
const approveUrl = start.json.verification_uri_complete
const expiresIn = Number(start.json.expires_in) || 900

say('')
say('  code: ' + userCode)
say('  open: ' + approveUrl)
say('')
say('Approve it in the browser; this window waits for the approval.')
openBrowser(approveUrl)

let pollMs = Math.max(Number(start.json.interval) || 5, 5) * 1000
const deadline = Date.now() + expiresIn * 1000
let token = ''
while (Date.now() + pollMs < deadline) {
  await new Promise((r) => setTimeout(r, pollMs))
  const res = await post('/api/device/token', {
    device_code: deviceCode,
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
  })
  const err = res.json && res.json.error
  if (res.ok && res.json && res.json.access_token) {
    token = res.json.access_token
    break
  }
  if (err === 'authorization_pending') continue
  if (err === 'slow_down') {
    pollMs += 5000
    continue
  }
  say('Login failed: ' + ((res.json && res.json.error_description) || err || res.text.slice(0, 200)))
  process.exit(1)
}

if (!token) {
  say('The code expired before it was approved. Run login again.')
  process.exit(1)
}

const file = credentialsPath()
mkdirSync(dirname(file), { recursive: true })
writeFileSync(file, JSON.stringify({ apiKey: token, clientId: CLIENT_ID, savedAt: new Date().toISOString() }, null, 2) + '\n', { mode: 0o600 })

let who = ''
try {
  const res = await fetch(GEN + '/account/profile', { headers: { authorization: 'Bearer ' + token } })
  if (res.ok) {
    const prof = await res.json()
    who = prof.githubUsername || prof.name || ''
  }
} catch {}

say('')
say('Signed in' + (who ? ' as ' + who : '') + '. Key stored in ' + file)
say('story.mjs will use it automatically.')

