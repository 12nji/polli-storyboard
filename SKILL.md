---
name: polli-storyboard
description: Turn a one-line idea into an illustrated micro-story — four consistent image panels, captions, an optional narrated track, and a self-contained HTML page — using Pollinations models. Use when the user asks for a comic strip, a picture book page, a storyboard, a visual story, or an illustrated scene sequence.
license: MIT
metadata:
  author: 12nji
  homepage: https://github.com/12nji/polli-storyboard
---

# Polli Storyboard

Make a small piece of visual storytelling out of one sentence. The skill writes a four-panel
script with a text model, renders the panels with an image model while holding one shared art
style, and optionally records a narration track. Everything goes through the Pollinations API,
so one key covers text, image and audio.

## When to use it

Use it when someone says any of these:

- "make me a comic about ..."
- "turn this into a picture story / storyboard / picture book page"
- "illustrate this scene in four beats"
- "I want a little visual story for ..."

Do not use it for a single standalone image — call the image endpoint directly for that.

## Before you run it

1. A signed-in Pollinations account. Run `node scripts/login.mjs` once: it opens the Pollinations
   approval page, waits for the click, and stores the key for the script. `--key sk_...` and
   `POLLINATIONS_API_KEY` also work when a key already exists. Never commit the key, never paste
   it into a prompt.
2. Node 18 or newer. The script has no dependencies.
3. Money: one story is roughly **$0.11** at default settings (four 768x1024 images plus a short
   TTS clip). Say the estimate out loud when the user cares about cost, and pass `--dry-run`
   first if you are unsure the idea is right — it costs nothing and prints every prompt.

## Run it

```bash
node scripts/login.mjs   # once per machine
node scripts/story.mjs \
  "a lighthouse keeper who befriends a cloud" \
  --out out/lighthouse
```

Useful flags:

| Flag | Default | What it does |
| --- | --- | --- |
| `--out <dir>` | `out/story` | Where panels, script and page are written |
| `--panels <n>` | `4` | Number of beats, 2 to 6 |
| `--style "<words>"` | picked by the text model | Force one art style for every panel |
| `--voice <name>` | none | Add narration with this TTS voice, e.g. `alloy`, `nova` |
| `--dry-run` | off | Write `story.json` only, call no image or audio model |

Output in `--out`:

- `story.json` — title, style, panels (caption + prompt), narration text
- `panel-1.png` ... — the rendered panels
- `narration.mp3` — only when `--voice` is set
- `index.html` — a self-contained page that shows the finished story; open it or screenshot it
- `index.md` — the same story as Markdown, for pasting into a chat

## How it works

1. **Script.** One chat completion asks for strict JSON: a title, one art-style sentence, and
   `n` beats, each with a short caption and an image prompt. The style sentence is reused
   verbatim on every panel — that is what keeps the four pictures looking like one story.
2. **Panels.** Each prompt becomes `<style>. <beat>. <shot language>. No text in the image.`
   The script sends them one at a time so a rate limit or a rejected prompt cannot strand
   half a story; a failed panel is reported and the rest continue.
3. **Narration.** Captions are joined into one paragraph and sent to a speech model. Skip it if
   the user only wants pictures; it is the slowest step.
4. **Page.** `index.html` is generated with the images inline as relative paths, so the folder
   can be zipped, committed, or served as a static site with no build step.

## What to check before handing the result over

- Open `index.html` (or look at the PNGs). If one panel drifted in style or character, rerun
  that single beat with `--panels` hitting the same idea and `--style` pinned to the sentence
  in `story.json`.
- Captions should read as a story, not as image descriptions. If they read like prompts, ask
  the text model for "captions that are spoken, not described" and rerun the script step.
- Keep the content safe for a public page by default. If a beat gets rejected by the image
  model, soften the wording rather than switching to a different model.

## Files

- `scripts/story.mjs` — the whole pipeline, dependency-free.
- `examples/` — a finished story you can look at without spending anything.

## Credit

Built on [Pollinations](https://pollinations.ai) — text, image and audio models behind one API.
