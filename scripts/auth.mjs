// Where the key lives after "node scripts/login.mjs" (device login).
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const configRoot =
  process.platform === 'win32'
    ? process.env.APPDATA || join(homedir(), 'AppData', 'Roaming')
    : process.env.XDG_CONFIG_HOME || join(homedir(), '.config')

export const credentialsPath = () => join(configRoot, 'polli-storyboard', 'credentials.json')

export function loadStoredKey() {
  try {
    const raw = JSON.parse(readFileSync(credentialsPath(), 'utf8'))
    return String(raw && raw.apiKey ? raw.apiKey : '').trim()
  } catch {
    return ''
  }
}

