#!/usr/bin/env node
// polli-storyboard: one idea -> illustrated micro-story on Pollinations models.
// Zero dependencies. Node 18+.

import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { loadStoredKey } from './auth.mjs'

const API = 'https://gen.pollinations.ai'
const TEXT_MODEL = process.env.STORY_TEXT_MODEL || 'openai/gpt-5.4-nano'
const IMAGE_MODEL = process.env.STORY_IMAGE_MODEL || 'microsoft/mai-image-2.7'
const TTS_MODEL = process.env.STORY_TTS_MODEL || 'openai/tts-1'

const args = process.argv.slice(2)
const flag = (name, fallback) => {
  const i = args.indexOf('--' + name)
  if (i < 0) return fallback
  const v = args[i + 1]
  return v && !v.startsWith('--') ? v : true
}
const idea = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--'))).join(' ').trim()
const outDir = resolve(String(flag('out', 'out/story')))
const panelCount = Math.max(2, Math.min(6, Number(flag('panels', 4)) || 4))
const forcedStyle = typeof flag('style', '') === 'string' ? String(flag('style', '')) : ''
const voice = typeof flag('voice', '') === 'string' ? String(flag('voice', '')) : ''
const dryRun = Boolean(flag('dry-run', false))

const key = String(flag('key', '') || process.env.POLLINATIONS_API_KEY || loadStoredKey() || '').trim()
if (!idea) fail('Give the story an idea: node scripts/story.mjs "a lighthouse keeper who befriends a cloud"')
if (!dryRun && !key) fail('Not signed in: run "node scripts/login.mjs" once, or set POLLINATIONS_API_KEY, or pass --key sk_... (--dry-run prints the prompts with no key at all).')

function fail(msg) { console.error('story: ' + msg); process.exit(1) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function call(path, body, { raw = false, tries = 3 } = {}) {
  let last = ''
  for (let i = 0; i < tries; i++) {
    const res = await fetch(API + path, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (res.ok) return raw ? Buffer.from(await res.arrayBuffer()) : res.json()
    last = res.status + ' ' + (await res.text()).slice(0, 300)
    if (![429, 500, 502, 503, 504].includes(res.status)) break
    await sleep(1500 * (i + 1))
  }
  throw new Error(path + ' -> ' + last)
}

function buildPrompt(title, style) {
  return [
    'You write short illustrated stories. Return strict JSON only, no prose around it.',
    'Shape: {"title": string, "style": string, "panels": [{"caption": string, "prompt": string}], "narration": string}',
    'Rules:',
    '- "style" is one sentence naming medium, palette and light, e.g. "soft gouache illustration, muted teal and amber, late afternoon light". It is reused on every panel, so it must be self-contained.',
    '- Exactly ' + panelCount + ' panels that tell one small arc: setup, turn, small climax, landing.',
    '- "caption" is narration the reader hears: 6 to 14 words, present tense, spoken not described. No camera talk.',
    '- "prompt" is the picture in English: who, where, what is happening, framing. No style words, no text in image, no artist names.',
    '- "narration" joins the captions into one paragraph for a voice track.',
    'The idea: ' + idea,
  ].join('\n')
}

function parseStoryJson(text) {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('model did not return JSON')
  const j = JSON.parse(text.slice(start, end + 1))
  if (!j.title || !Array.isArray(j.panels) || !j.panels.length) throw new Error('JSON is missing title or panels')
  return j
}

function html(story, panelFiles, narrationFile) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  const panels = story.panels.map((p, i) => [
    '    <figure>',
    '      <img src="' + esc(panelFiles[i]) + '" alt="' + esc(p.caption) + '">',
    '      <figcaption>' + (i + 1) + '. ' + esc(p.caption) + '</figcaption>',
    '    </figure>',
  ].join('\n')).join('\n')
  const audio = narrationFile ? '\n    <audio controls src="' + esc(narrationFile) + '"></audio>' : ''
  return [
    '<!doctype html>',
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>' + esc(story.title) + '</title>',
    '<style>',
    '  body { margin: 0; background: #14171c; color: #e9e4da; font: 17px/1.6 Georgia, serif; }',
    '  main { max-width: 720px; margin: 0 auto; padding: 48px 20px 72px; }',
    '  h1 { font-size: 34px; line-height: 1.15; letter-spacing: -0.01em; margin: 0 0 8px; }',
    '  .idea { color: #9aa3af; font-size: 15px; margin: 0 0 32px; }',
    '  figure { margin: 0 0 36px; }',
    '  img { width: 100%; border-radius: 4px; display: block; box-shadow: 0 10px 30px rgba(0,0,0,.35); }',
    '  figcaption { margin-top: 12px; color: #cfc7b8; }',
    '  audio { width: 100%; margin: 0 0 36px; }',
    '  footer { color: #6f7783; font-size: 13px; border-top: 1px solid #262b33; padding-top: 16px; }',
    '</style></head><body><main>',
    '    <h1>' + esc(story.title) + '</h1>',
    '    <p class="idea">' + esc(idea) + '</p>' + (audio ? '\n' + audio : ''),
    panels,
    '    <footer>Style: ' + esc(story.style) + ' · Generated with Pollinations models.</footer>',
    '</main></body></html>',
  ].join('\n')
}

function markdown(story, panelFiles) {
  const lines = ['# ' + story.title, '', '> ' + idea, '']
  story.panels.forEach((p, i) => {
    lines.push('![' + p.caption + '](' + panelFiles[i] + ')', '', '**' + (i + 1) + '.** ' + p.caption, '')
  })
  lines.push('---', '', '*Style: ' + story.style + ' — made with Pollinations.*', '')
  return lines.join('\n')
}

async function main() {
  console.log('idea  : ' + idea)
  console.log('model : ' + TEXT_MODEL + ' + ' + IMAGE_MODEL + (voice ? ' + ' + TTS_MODEL : ''))
  console.log('out   : ' + outDir)
  await mkdir(outDir, { recursive: true })

  const scriptRes = await call('/v1/chat/completions', {
    model: TEXT_MODEL,
    messages: [{ role: 'user', content: buildPrompt(idea, forcedStyle) }],
    response_format: { type: 'json_object' },
    temperature: 0.9,
  })
  const story = parseStoryJson(scriptRes.choices?.[0]?.message?.content || '')
  story.panels = story.panels.slice(0, panelCount)
  if (forcedStyle) story.style = forcedStyle
  if (!story.narration) story.narration = story.panels.map((p) => p.caption).join(' ')
  console.log('title : ' + story.title)
  console.log('style : ' + story.style)

  await writeFile(join(outDir, 'story.json'), JSON.stringify({ idea, ...story }, null, 2) + '\n', 'utf8')
  if (dryRun) {
    story.panels.forEach((p, i) => console.log('\n[' + (i + 1) + '] ' + p.caption + '\n    prompt: ' + p.prompt))
    console.log('\ndry run: story.json written, no images or audio requested.')
    return
  }

  const panelFiles = []
  for (let i = 0; i < story.panels.length; i++) {
    const p = story.panels[i]
    const prompt = story.style + '. ' + p.prompt + ' Cinematic composition, no text in the image.'
    process.stdout.write('panel ' + (i + 1) + '/' + story.panels.length + ' ... ')
    try {
      const r = await call('/v1/images/generations', {
        model: IMAGE_MODEL, prompt, width: 768, height: 1024, n: 1, response_format: 'b64_json',
      })
      const b64 = r.data?.[0]?.b64_json
      if (!b64) throw new Error('no image in response')
      const file = 'panel-' + (i + 1) + '.png'
      await writeFile(join(outDir, file), Buffer.from(b64, 'base64'))
      panelFiles.push(file)
      console.log('ok')
    } catch (e) {
      console.log('failed: ' + e.message)
      story.panels[i].caption += ' (panel failed)'
    }
  }

  let narrationFile = ''
  if (voice && panelFiles.length) {
    process.stdout.write('narration ... ')
    try {
      const audio = await call('/v1/audio/speech', { model: TTS_MODEL, input: story.narration, voice }, { raw: true })
      narrationFile = 'narration.mp3'
      await writeFile(join(outDir, narrationFile), audio)
      console.log('ok')
    } catch (e) { console.log('failed: ' + e.message) }
  }

  await writeFile(join(outDir, 'index.html'), html(story, panelFiles, narrationFile), 'utf8')
  await writeFile(join(outDir, 'index.md'), markdown(story, panelFiles), 'utf8')
  await writeFile(join(outDir, 'story.json'), JSON.stringify({ idea, ...story, panels_files: panelFiles, narration_file: narrationFile }, null, 2) + '\n', 'utf8')
  console.log('\ndone  : ' + join(outDir, 'index.html'))
  console.log('cost  : about $' + (0.026 * panelFiles.length + (narrationFile ? 0.002 : 0)).toFixed(3) + ' at default settings')
}

main().catch((e) => fail(e.message))
