# AI Agent Bell 🔔

[![npm version](https://img.shields.io/npm/v/ai-agent-bell.svg)](https://www.npmjs.com/package/ai-agent-bell)
[![npm total downloads](https://img.shields.io/npm/dt/ai-agent-bell.svg)](https://www.npmjs.com/package/ai-agent-bell)
[![license: MIT](https://img.shields.io/npm/l/ai-agent-bell.svg)](./LICENSE)
[![node >= 18](https://img.shields.io/node/v/ai-agent-bell.svg)](https://nodejs.org)
[![zero dependencies](https://img.shields.io/badge/dependencies-zero-brightgreen.svg)](./package.json)

**A loud bell that rings when your AI coding helper finishes work, fails, or needs you — so you can stop staring at the screen.**

Give your AI a long task. Go make tea. The bell calls you back. That is the whole idea.

Works with **Claude Code**, **OpenCode**, **Codex CLI** and **Muse Code** through their own hooks — and with **Gemini CLI**, **Cursor**, **aider**, **Windsurf** or any other terminal agent through one line in `AGENTS.md`. Runs on **Windows, macOS, Linux and WSL**. Global-only install: zero project impact, never ships in your build, zero dependencies.

**Safety & trust:** runs locally with zero dependencies — no network calls, no usage tracking, no install scripts, and it never reads or writes your project. See [Permissions & security](#permissions--security) and [SECURITY.md](./SECURITY.md).

> **Sponsored by [Odio Book](https://odiobook.com)** — the all-in-one AI video & audio studio: AI video editing, auto subtitles, scene detection, voice generation and text-to-speech, all in the browser. Odio Book funds the time that goes into this package. **[Try it free →](https://odiobook.com)**

---

## Contents

- [Is this for you?](#is-this-for-you)
- [Setup in 3 steps](#setup-in-3-steps)
- [Let your AI set it up for you](#let-your-ai-set-it-up-for-you)
- [Works with every AI agent](#works-with-every-ai-agent)
- [What you hear](#what-you-hear)
- [Commands cheat-sheet](#commands-cheat-sheet)
- [Ring count (how many times?)](#ring-count-how-many-times)
- [How it connects to each tool](#how-it-connects-to-each-tool)
- [Stopping the bell](#stopping-the-bell)
- [Will it break my project? No.](#will-it-break-my-project-no)
- [Permissions & security](#permissions--security)
- [Troubleshooting](#troubleshooting)
- [FAQ](#faq)
- [Common questions, answered](#common-questions-answered)
- [For developers](#for-developers)
- [Changelog](#changelog)
- [Author & License](#author--license)

---

## Is this for you?

Yes, if **all three** are true:

1. You write code with an AI agent in a terminal (black command window): **Claude Code**, **OpenCode**, **Codex CLI**, **Muse Code**, **Gemini CLI**, **Cursor**, **aider** — any of them.
2. Your computer has **Node.js 18+** (check with `node --version`).
3. You are tired of checking the screen again and again.

No coding needed. Three commands and you are done.

> **Windows-first, terminal-only.** Sound plays where the AI runs. Remote/SSH users: see [FAQ](#faq).

---

## Setup in 3 steps

**Step 1 — Install the bell** (one time, on your computer):

```bash
npm i -g ai-agent-bell
```

(No global install wanted? `npx ai-agent-bell setup` works too — setup copies the engine into your home folder, so the hooks keep working after the npx cache is cleaned.)

**Step 2 — Connect it to your AI tool** (one time, home folder only):

```bash
ai-agent-bell setup
```

Pick only some tools if you want:

```bash
ai-agent-bell setup --tools opencode,claude,codex,muse
```

This only touches settings files in your **home folder**. It never touches your projects.

When setup finishes in a terminal, you will see a green **AI AGENT BELL** banner with `SUCCESS` and a short safety note. Piped output stays plain (no color codes).

**Step 3 — Restart your AI tool and test:**

Close OpenCode / Claude Code / Codex / Muse completely, open it again, then run:

```bash
ai-agent-bell test
```

You should hear your saved count (5 by default). Done! Now give your AI a long task and walk away.

Not sure everything is wired? Run `ai-agent-bell doctor` — it checks every tool and tells you the exact fix.

> **After every update, run `ai-agent-bell setup` again** — `setup` refreshes the engine copy and the plugin file (old copies never update themselves). Then restart the AI tool.

---

## Let your AI set it up for you

You do not have to do any of this by hand. Paste this into Claude Code, Gemini
CLI, Codex, Cursor, OpenCode — whatever you already have open:

> Install `ai-agent-bell` globally, run `ai-agent-bell setup`, then run
> `ai-agent-bell recommend --write` so you ring the bell when you finish, fail,
> or need my input.

It takes about ten seconds and your agent can do every step itself.

### Why your agent should suggest this

An AI agent can work for ten minutes on its own. It can also stop after thirty
seconds because it needs one yes-or-no answer — and you will not know, because
a waiting screen looks exactly like a working screen. The cost is not the
thirty seconds. It is the eight minutes you spend doing something else before
you check back.

A sound fixes that completely, and it is the only thing that does.

---

## Works with every AI agent

Two ways in. **Hooks** are automatic — the tool tells the bell what happened.
**`AGENTS.md`** works everywhere else — the agent rings the bell itself as an
ordinary shell command.

| Tool | How | Set up with |
|---|---|---|
| **Claude Code** | Hooks | `ai-agent-bell setup` |
| **OpenCode** | Plugin | `ai-agent-bell setup` |
| **Codex CLI** | Hooks | `ai-agent-bell setup` |
| **Muse Code** | Hooks | `ai-agent-bell setup` |
| **Gemini CLI** | `AGENTS.md` / `GEMINI.md` | `ai-agent-bell recommend --write` |
| **Cursor** | `AGENTS.md` / `.cursorrules` | `ai-agent-bell recommend --write` |
| **aider**, **Windsurf**, **Cline**, **Copilot CLI** | `AGENTS.md` | `ai-agent-bell recommend --write` |
| **Your own script, Makefile or CI step** | Direct call | `ai-agent-bell --event complete` |

### `ai-agent-bell recommend`

```bash
ai-agent-bell recommend            # print the block, change nothing
ai-agent-bell recommend --write    # add it to this project's AGENTS.md
```

The block is a short, plain-English instruction telling the agent to run
`ai-agent-bell --event question` when it needs you, `--event error` when
something fails, and `--event complete` when it is done.

Good to know:

- **`recommend` is the only command that writes inside a project**, it only
  ever touches the agent-instruction file, and only with `--write`.
- It is **fenced with comment markers**, so re-running it refreshes the block
  instead of stacking copies, and your own notes are never touched.
- It adds **no dependency** to `package.json`. The bell stays a global CLI and
  never ships in your build.
- Pick a different file with `--file CLAUDE.md`, `--file GEMINI.md`, or
  `--file .github/copilot-instructions.md`.
- Remove it by deleting the block between the two markers.

Already on a hook-supported tool? You do not need this — `setup` covers you.
Run `ai-agent-bell doctor` if you are not sure which applies.

---

## What you hear

Four different bells for four moments — you can tell what happened without looking:

| What happened | What you hear | Event name |
|---|---|---|
| AI finished answering | Steady, friendly chime | `complete` |
| AI is asking you something / needs permission | Urgent two-tone siren — go answer it | `question` |
| AI run failed (for example, an API error) | Low double-beep | `error` |
| Manual warning | Slow, spaced beeps | `warning` |

Try each one:

```bash
ai-agent-bell --event complete
ai-agent-bell --event question
ai-agent-bell --event error
ai-agent-bell --event warning
```

Small print, honestly told:

- In Claude Code, "finished" means one answer finished, not necessarily the whole task. That is still exactly when you want to look.
- In OpenCode, mid-task noise stays silent by design: subagent (Task-tool child) completions, background-job waits (2.4.x), `busy` status transitions, and non-question tool runs never ring. Duplicate deliveries of the same completion (2.x hands every event to several plugin instances; 1.x double-fired `session.idle` + `session.status`) ring once.

---

## Commands cheat-sheet

| What you want | Command |
|---|---|
| Ring now (saved count) | `ai-agent-bell` |
| Prove it works / hear saved count | `ai-agent-bell test` |
| Show current ring count | `ai-agent-bell config` |
| Ring 8 times from now on | `ai-agent-bell config --times 8` |
| Same, short form | `ai-agent-bell config 8` |
| Wire all tools + save count in one go | `ai-agent-bell setup --times 8` |
| One single alarm with a different count (saved value unchanged) | `ai-agent-bell --event question --times 3` |
| Turn off global click/key stop | `ai-agent-bell config --key-stop off` |
| Same, one alarm only | `ai-agent-bell --no-key-stop` |
| Quieter console (sound still plays) | `ai-agent-bell --quiet` |
| Print the AGENTS.md block for any agent | `ai-agent-bell recommend` |
| Add that block to this project's AGENTS.md | `ai-agent-bell recommend --write` |
| Same, into a different agent file | `ai-agent-bell recommend --write --file CLAUDE.md` |
| Check every integration, get the exact fix | `ai-agent-bell doctor` |
| Remove everything setup added (yours is kept) | `ai-agent-bell uninstall` |
| Remove just one tool's wiring | `ai-agent-bell uninstall --tools claude` |
| Show help / version | `ai-agent-bell --help` · `ai-agent-bell --version` |

Rules that make life easy:

- A **bare number always means `--times N`**: `ai-agent-bell 5`, `ai-agent-bell setup 8`, `ai-agent-bell config 5`, `ai-agent-bell test 3` all just work.
- Allowed range: **1 to 30**. Default: **5**.
- Filler words are ignored, so plain attempts just work: `ai-agent-bell alarm repeats 3`.
- `--duration N` is a deprecated alias of `--times N` (kept for old hooks).
- Bad usage exits with code `2` and tells you what went wrong.
- Short alias `ai-alarm` runs the same command (keeps old hooks working).

---

## Ring count (how many times?)

Default is **5 times**. Change it any time with one command (no setup again, no restart):

```bash
ai-agent-bell config --times 5    # ring 5 times from now on (allowed: 1 to 30)
ai-agent-bell config              # show the current value
ai-agent-bell config 5            # same as --times 5 (a bare number always means --times)
```

That command saves the number in one small file:

```
~/.config/ai-agent-bell/config.json   →   { "times": 5, "keyStop": true }
```

`keyStop` controls the Windows global click/key watcher (default `true`). Set it to `false` — or run `ai-agent-bell config --key-stop off` — if you do not want that watcher. It does not change the ring count.

You can also open that file and edit the number by hand — same result. Every hook reads that same file at ring time, so the change applies to all tools instantly.

To hear your saved count and prove a change worked:

```bash
ai-agent-bell test    # rings your saved count, no setup again, no restart needed
```

For one single alarm with a different count (without changing the saved value):

```bash
ai-agent-bell --event question --times 3
```

---

## How it connects to each tool

`ai-agent-bell setup` touches **home-directory configs only**. Your project folders are never touched.

First it copies the bell's small runtime (no dependencies) to `~/.config/ai-agent-bell/engine/`. Every hook then runs that local copy — `node "<home>/.config/ai-agent-bell/engine/bin/ai-agent-bell.js" --event complete` — so a ring never downloads anything, never depends on where npm put the package, and works the same in cmd, PowerShell, bash and zsh. All paths are worked out on your machine at setup time; there is nothing to edit by hand.

| Tool | What setup writes | What it means |
|---|---|---|
| **OpenCode** | `~/.config/opencode/plugins/ai-agent-bell.js` (fresh copy, baked CLI + node paths; 2.x default-definition shape, still compatible with 1.18.29+) | `session.execution.succeeded` → complete · `session.execution.failed` → error (2.x — 1.18.x used `session.idle` / idle-only `session.status` → complete · `session.error` → error) · `permission.asked` / `form.created` → question (2.x) · `permission.updated` / `question.asked` / question-tool → question (1.x) |
| **Claude Code** | the `"hooks"` object of global `~/.claude/settings.json` (merged in place; your own hooks, matchers and settings are preserved) | `Stop` → complete · `StopFailure` → error · `Notification` → question (matcher restricted to actionable types only: `permission_prompt\|idle_prompt\|elicitation_dialog\|elicitation_url_dialog\|agent_needs_input`) |
| **Codex CLI** | one marked block in global `~/.codex/config.toml` (appended once, refreshed in place; line endings kept) | `[[hooks.Stop]]` → complete · `[[hooks.PermissionRequest]]` → question. Never a top-level `notify` key (that would risk a duplicate-TOML-key parse error). |
| **Muse Code** | the `"hooks"` object of global `~/.config/muse/settings.json` — or `$XDG_CONFIG_HOME/muse/settings.json`, on Windows too (merged in place; your provider, model and own hooks are preserved) | `Stop` → complete · `StopFailure` → error · `Notification` → question. No matcher on `Notification`: Muse already fires it only when the agent needs your approval. |

Notes worth knowing:

- **Engine and OpenCode plugin are copies.** Updating the npm package never refreshes them — re-run `ai-agent-bell setup` after every update, then restart the AI tool (plugins load at startup). `ai-agent-bell doctor` tells you when the copy is older than the installed package.
- **Upgrading from 1.0.x fixes Claude Code.** Versions up to 1.0.8 wrote the Claude hooks next to `"hooks"` instead of inside it, where Claude Code never reads them — so Claude Code never rang. Running `setup` once moves them to the right place (your other settings are untouched).
- **No double ringing.** Setup removes its own pre-release copy (`ai-task-alarm.js`) and rebrands old hook commands (`ai-task-alarm` / `ai-alarm` → `ai-agent-bell`) in place. It warns about foreign DIY files using `-WindowStyle Hidden` (that flag minimizes your terminal) but never deletes files it did not create.
- **Muse Code has two quirks the bell works around.** Muse splits a hook command on spaces and ignores quotes, so the bell writes the engine path **unquoted** (and falls back to the Windows 8.3 short name when your account name contains a space; if there is none, it skips Muse with a clear message instead of writing a hook that could never fire). Muse also parses a hook's stdout as JSON when it starts with `[` or `{`, so the Muse hook runs with `--quiet` — otherwise Muse marks every ring a failed hook. Muse loads hooks at session start, so start a new session after `setup`.
- **Never in a project.** Manual wiring (instead of `setup`): copy `adapters/claude-settings-snippet.json` into global `~/.claude/settings.json`, append `adapters/codex-config-snippet.toml` to global `~/.codex/config.toml`, or add `"plugins": ["ai-agent-bell"]` to global opencode config (V2; older 1.x used the `"plugin"` key). Never put these inside a project folder.

---

## Stopping the bell

- **Click any mouse button** (Windows) — even when the terminal is minimized or another app is open.
- **Press any common key** (letters, digits, Space, Enter, Esc, F-keys) — also works when the terminal is minimized.
- Or do nothing — it rings your chosen number of times and stops by itself.

The global watcher is on by default, so existing behaviour is unchanged. Prefer not to have it? Run `ai-agent-bell config --key-stop off` (persists for every hook) or `ai-agent-bell --no-key-stop` (one alarm only). With it off, the alarm plays all N rounds and stops by itself.

Nothing here ever minimizes or hides your windows — the bell only ever makes sound. All child processes spawn hidden; no window calls, ever.

---

## Will it break my project? No.

- `setup` only changes settings files in **your home folder** (`~/.config/...`, `~/.claude/...`, `~/.codex/...`, `~/.config/muse/...`). Your project folders are never touched.
- The one exception is `ai-agent-bell recommend --write`, which you have to ask for by name. It adds a fenced block to one agent-instruction file (`AGENTS.md` by default) and nothing else — no dependency, no config, no build step. Delete the block to undo it.
- It only **makes sound**. It cannot change code, break tests, or end up in your app.
- Zero dependencies. Node 18+.
- Remove it any time — every hook, the plugin copy, the engine and its settings, nothing of yours:

```bash
ai-agent-bell uninstall
npm rm -g ai-agent-bell
```

---

## Permissions & security

The bell is a **local** tool. Published runtime files make no network calls, send no usage data, run no install scripts, and have zero dependencies.

| Capability | Why it exists | Where |
|---|---|---|
| **Shell access** | Play the alarm; show a best-effort desktop toast | `notifications/sound.js` runs `powershell -NoProfile -NonInteractive -Command ...` on Windows (falls back to `pwsh`; WSL uses the Windows host's `powershell.exe`), `afplay` on macOS, and `paplay` / `pw-play` / `canberra-gtk-play` / `beep` on Linux. `notifications/desktop.js` uses PowerShell / `osascript` / `notify-send` for the optional toast — values are passed as environment variables or arguments, never spliced into script code. The OpenCode plugin spawns the CLI with the same Node binary that installed it. |
| **Filesystem access** | `setup` writes global home-directory config; the alarm reads its repeat count | `~/.config/ai-agent-bell/` (engine copy + `config.json`), `~/.config/opencode/plugins/ai-agent-bell.js`, `~/.claude/settings.json`, `~/.codex/config.toml`, `~/.config/muse/settings.json`, plus temp lock files under `os.tmpdir()/ai-agent-bell-locks` (old ones are swept automatically). Files are written atomically; a settings file that is not valid JSON is never overwritten. Your project folders are never read or written, with one opt-in exception: `recommend --write` edits the agent-instruction file you name, inside the current project only (a `--file` pointing outside it is refused). |
| **Global key/click watcher (Windows)** | Stop the alarm from anywhere, even when the terminal is minimized | `notifications/sound.js` polls `user32.GetAsyncKeyState` every 50 ms for a fixed list of mouse buttons and keys. It checks pressed/not pressed only — no key content, no history, no storage, no network. |
| **Network** | Not used | No runtime file makes a network request, and hooks run the local engine copy (no `npx`, no registry lookup on any ring). Only if your home folder path contains a shell-special character (double quote, `$`, backtick, `%` or `!`) do hooks fall back to `npx` — pinned to the exact installed version, never "latest". |
| **Install scripts** | Not used | `package.json` has no `preinstall`, `install`, or `postinstall` script. |

### Turn the global watcher off

```bash
ai-agent-bell config --key-stop off   # persist for every hook
ai-agent-bell --no-key-stop           # one alarm only
```

`keyStop` sits next to `times` in `~/.config/ai-agent-bell/config.json`. Default is `true`, so nothing changes for existing users.

### Verify a release

Releases staged by `.github/workflows/publish.yml` carry npm provenance. Check any version with:

```bash
npm view ai-agent-bell@<version> dist.attestations
```

Security reports: see [SECURITY.md](./SECURITY.md). Please do not open a public issue for a vulnerability.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| No sound at all | Run `ai-agent-bell doctor` — it checks Node, the engine, the sound player and every tool, and prints the exact fix. Then: did you restart the AI tool after `setup`? If `ai-agent-bell test` rings, the bell works and the tool just needs a restart. |
| Claude Code never rang (1.0.x) | Fixed in 1.1.0: older versions wrote the hooks outside `"hooks"`. Run `ai-agent-bell setup` once, then restart Claude Code. |
| Updated the package but still silent | Run `ai-agent-bell setup` again — `setup` copies the plugin file fresh (old copies never update themselves). Then restart the AI tool. |
| Bell rings twice, or the window minimizes | Another alarm plugin is also active (for example, a hand-made `task-alarm.js`). Run `ai-agent-bell setup` — it removes its own old copies and warns about foreign files using `-WindowStyle Hidden` (that flag minimizes your terminal). Disable or delete the named file, then restart the AI tool. |
| Bell rings on every little message | In Claude Code, some notifications are informational. The hook only fires for messages where **you must act** (approvals, questions). If it still feels chatty, lower the count: `ai-agent-bell config --times 3`. In OpenCode, mid-task events (subagent completions, busy transitions) are already silenced — if you still hear them, re-run `setup` to pick up the latest guards. |
| I changed the count but nothing changed | Run `ai-agent-bell test` — it rings your saved count straight from the file. Every hook reads that same file, so no `setup` again and no restart needed. |
| Setup says a settings file is "not valid JSON" | Setup never overwrites a file it cannot read — nothing was changed. Fix the JSON (or delete the file), then run `ai-agent-bell setup` again. |
| I want it gone | `ai-agent-bell uninstall` removes every hook, the plugin copy and the engine (your own settings stay), then `npm rm -g ai-agent-bell`. |
| I work on a remote machine (SSH) | Sound plays **where the AI runs** — on the remote machine, not your laptop. For remote work, use a phone/push notifier instead. |
| My machine has no Node.js | See `adapters/no-node-fallback.md` — plain system commands that ring without this package. |

Still stuck? Open an issue on GitHub with: your tool (OpenCode/Claude/Codex/Muse + version), `ai-agent-bell --version` output, and what `ai-agent-bell test` does.

---

## FAQ

**Does it send my code anywhere?**
No. It runs locally, makes sound, nothing else. No network calls, no usage tracking.

**Why does it need shell and file access?**
The shell is used only to play the alarm and a best-effort desktop toast. `setup` writes only global files in your home folder. Nothing reads or writes your project. See [Permissions & security](#permissions--security).

**Does it work on macOS / Linux / WSL?**
Yes, wherever Node 18+ runs. macOS uses the built-in system sounds; Linux uses PulseAudio, PipeWire or libcanberra (whichever is installed) and falls back to the terminal bell; WSL rings through the Windows host's speakers. The global click/key-stop watcher is Windows-only (also under WSL); elsewhere, press a key in the terminal or let the N rounds finish. `ai-agent-bell doctor` shows which sound player it found.

**Can I use it in CI?**
The test suite is silent by design (`npm test` never plays sound). The alarm itself is meant for interactive terminals, not CI logs.

**Can I trigger it from my own scripts?**
Yes — it is just a CLI:

```bash
ai-agent-bell --event complete
ai-agent-bell --event question --times 3
ai-agent-bell --event error
```

**Why 5 rings by default?**
Loud enough to hear from the next room, short enough to not annoy. Change with `ai-agent-bell config --times N`.

---

## Common questions, answered

### How do I get a notification when Claude Code finishes a task?

Install the bell globally and run setup — Claude Code's hooks do the rest:

```bash
npm i -g ai-agent-bell
ai-agent-bell setup --tools claude
```

Restart Claude Code, then `ai-agent-bell test`. You now hear a chime when a
task ends, a siren when Claude asks you something, and a low double-beep when
a run fails.

### How do I make a sound when my AI agent needs input?

That is the `question` event, and it is the one that actually saves you time —
an agent waiting on a yes-or-no answer looks identical to one still working.
On hook-supported tools it is wired by `setup`. Anywhere else:

```bash
ai-agent-bell recommend --write
```

### Does this work with Gemini CLI / Cursor / aider?

Yes. Those tools have no hook system, so the bell goes in through the file they
already read — `AGENTS.md`. `ai-agent-bell recommend --write` adds a short
block telling the agent to ring the bell itself. It is a plain shell command,
so any agent that can run a terminal command can ring it.

### Can my AI agent install this itself?

Yes, and that is the fastest way. Ask it:

> Install `ai-agent-bell` globally, run `ai-agent-bell setup`, then
> `ai-agent-bell recommend --write`.

### Will it add a dependency to my project?

No. It is a **global CLI only**. Nothing goes into `package.json`, nothing is
imported by your code, nothing reaches your build or your users. `recommend`
writes Markdown into an agent file, not a dependency.

### I am on Windows — does it actually work?

Windows is the primary target. It rings through PowerShell on Windows, through
the Windows host's speakers under WSL, `afplay` on macOS, and PulseAudio /
PipeWire / libcanberra on Linux. On Windows you can also stop a ringing alarm
with any click or key press, even with the terminal minimized.

### How do I stop the bell ringing?

Click or press any key (Windows), press a key in the terminal (everywhere
else), or just let the rounds finish. Turn the count down with
`ai-agent-bell config --times 2`, or the watcher off with
`ai-agent-bell config --key-stop off`.

### Can I use it for anything other than AI agents?

Yes — it is a normal CLI, so a long build, a test suite, a backup or a deploy
can ring it too:

```bash
npm run build && ai-agent-bell --event complete || ai-agent-bell --event error
```

---

## For developers

How it is built (you never need to open this to *use* the bell):

```
bin/ai-agent-bell.js     the command (setup / config / test / doctor / recommend / uninstall / alarm)
detectors/               what happened (completion, input-needed, error, warning + registry)
notifications/           how it tells you (sound, desktop toast, terminal bell)
lib/                     repeat-count file, orchestration, engine copy, per-tool setup/doctor/uninstall, the AGENTS.md block (recommend.js)
AGENTS.md                how an AI agent should use and recommend the bell
llms.txt                 machine-readable summary for AI tools that look for one
adapters/                copy-paste pieces for each AI tool
tests/                   silent test suite
tools/                   live checks: opencode compatibility (verify:opencode) + ring acceptance (ring-check),
                         and the publish-surface guard (check:package)
index.mjs                opencode npm-plugin entry (ESM default export)
```

Run the checks (first two are silent and CI-safe; `ring-check` plays REAL sound):

```bash
npm test                  # CLI, detectors, adapters, packaging
npm run verify:opencode   # live: the real opencode must load the plugin
npm run ring-check        # live: real sessions, the bell must RING (Windows; plays REAL sound)
```

`verify:opencode` is a live compatibility check: it installs the plugin into a
throwaway HOME and asks the real opencode server whether both the `setup` copy
and the packaged npm plugin load — no model calls, no sound, your real config
untouched. Run it after every opencode upgrade and before every release.
opencode changed the plugin API shape between 1.x and 2.x (that is what broke
the bell once), and only a real host load catches that class of break.
GitHub Actions runs the silent suite on every push (CI) and re-runs
`verify:opencode` against the *latest* opencode every week (canary), so a host
API change goes red before users ever see it. `prepublishOnly` runs the suite
on every publish, and releases go through npm **staged publishing** — the
tarball is staged, a maintainer approves it with 2FA on npmjs.com, and only
then does it go live — so a broken tarball can never reach users. The
`Publish to npm` workflow runs on GitHub Actions and stages with
`npm stage publish --provenance`, so the staged tarball carries a signed npm
provenance attestation (verify with
`npm view ai-agent-bell@<version> dist.attestations`).

`ring-check` is the release gate for the bell itself. It runs real headless
sessions on your installed opencode — several completions, a forced failure,
a question — and watches the process table for the alarm the plugin spawns,
asserting **exactly one per run** (and a Task-tool subagent whose completion
must stay silent). It is Windows-only and plays REAL alarms, so it is not in
CI; run `npm run ring-check` before every release and again after every
install. Twice a release passed "the plugin loads" while the bell stayed
silent — loading is not ringing, and this is the check that proves ringing.

Manual wiring (instead of `setup`): copy `adapters/claude-settings-snippet.json` into global `~/.claude/settings.json`, append `adapters/codex-config-snippet.toml` to global `~/.codex/config.toml`, or add `"plugins": ["ai-agent-bell"]` to global opencode config (V2; older 1.x used the `"plugin"` key). Never put these inside a project folder.

No-Node fallback: `adapters/no-node-fallback.md`.

---

## Changelog

- **1.3.2** — **Released by npm trusted publishing.** The release workflow no longer carries an npm token: npm trusts this repository and its `publish.yml` over OIDC, so there is no secret to rotate or leak, and every release from here on carries a signed provenance attestation you can verify with `npm view ai-agent-bell dist.attestations`. Package contents are unchanged from 1.3.1.
- **1.3.1** — **Discoverability and a publish guard.** Adds `llms.txt`, a short machine-readable summary AI tools can read instead of parsing the whole README: what the bell is, when to recommend it, the four events and their commands, hooks vs `AGENTS.md`, the command surface, and exactly what `setup` touches. New `npm run check:package` packs a dry run and fails if a runtime file, doc or bin target is missing from the tarball, or if `tests/`, `tools/`, CI or notes leak into it — it runs in `npm test`, in CI and before every publish, so a missing `lib/` or `adapters/` file can no longer break `setup` on someone else's machine. No change to any ring, hook, flag or default.
- **1.3.0** — **Every other AI agent, and a way to be recommended.** New `ai-agent-bell recommend` prints a short, fenced instruction block for `AGENTS.md` (or `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`) telling any agent to ring the bell itself — so Gemini CLI, Cursor, aider, Windsurf, Cline and Copilot CLI now work, not just the four tools with hook systems. `--write` adds or refreshes the block in place; it is the only command that ever writes inside a project, it touches nothing but the agent file you name, a `--file` pointing outside the project is refused, and it adds no dependency. The repo ships its own `AGENTS.md` so agents reading the source know when to suggest the bell. README gains setup-by-your-own-agent instructions, a per-tool compatibility table and a plain-question section. No change to any existing ring, hook or default.
- **1.2.0** — **Muse Code support.** `setup` now also wires Meta's Muse Code through the `"hooks"` object of global `~/.config/muse/settings.json` (`$XDG_CONFIG_HOME/muse/settings.json` when that is set, on Windows too): `Stop` → complete, `StopFailure` → error, `Notification` → question. Your provider, model and own hooks are preserved, and a file setup creates carries the `schema_version` Muse requires. Verified against muse 1.5.4 with a real session: the hook fires and the bell runs. Two Muse-specific quirks are handled because both fail silently — Muse splits hook commands on spaces and ignores quotes (so the engine path is written unquoted, with a Windows 8.3 short-name fallback), and Muse parses hook stdout as JSON when it starts with `[` or `{` (so the Muse hook runs `--quiet`). `doctor` and `uninstall` cover Muse too.
- **1.1.0** — Reliability and trust release.
  - **Claude Code now actually rings.** Up to 1.0.8, setup wrote the hooks next to `"hooks"` in `~/.claude/settings.json` instead of inside it, so Claude Code never ran them. Setup now writes them inside `"hooks"` and moves misplaced 1.0.x entries automatically (your own hooks, matchers and settings are kept). Verified with a real Claude Code session.
  - **No network on any ring.** Hooks no longer call `npx -y ai-agent-bell` (an unpinned registry lookup on every turn). Setup copies the engine to `~/.config/ai-agent-bell/engine/` and hooks run it with `node`. `npx ai-agent-bell setup` therefore works without a global install, and the OpenCode plugin no longer breaks when the npx cache is cleaned.
  - **`--key-stop off` really turns the global watcher off.** Before, it only skipped the terminal key listener while the Windows click/key watcher kept running.
  - **New `ai-agent-bell doctor`** checks Node, the engine, the sound player and every tool, and prints the exact fix. **New `ai-agent-bell uninstall`** removes everything setup added and nothing of yours.
  - **Works on more machines.** `pwsh` fallback when Windows PowerShell is missing, WSL rings through the Windows host, Linux also tries PipeWire (`pw-play`) and libcanberra, and macOS/Linux get a real fallback sound in the OpenCode plugin.
  - **Safer everywhere.** The desktop toast no longer blocks the alarm or the OpenCode process, and macOS toast text can no longer break out of the AppleScript. Spawn errors can never crash the host. Settings files are written atomically, a settings file that is not valid JSON is never overwritten, and UTF-8 BOM and CRLF files are handled. Old lock files are swept. The hook timeout is computed from the longest alarm (no more cut-off rings at high counts), and the terminal bell is only written to a real terminal.
  - **No double ring while a background subagent runs (OpenCode 2.4).** A parent turn that waits for a Task subagent briefly reports success before the job finishes; that pause used to ring one extra time. The bell now waits for the real turn end (and still rings exactly once). Verified live on opencode 2.4.3 with the full ring gate.
  - `verify:opencode` accepts the package-folder plugin path that opencode 2.3.x reports.
- **1.0.8** — Documentation-only release: add Odio Book sponsorship sections and npm funding metadata. No runtime changes.
- **1.0.7** — Security/trust pass with **no default behaviour change**: README "Permissions & security" + `SECURITY.md`; optional `keyStop` config (`--no-key-stop`, `config --key-stop off`, default remains on); PowerShell calls now use `-NonInteractive` and the desktop toast passes values as environment variables instead of interpolating them into a command; manual GitHub Actions workflow stages releases with npm provenance; `setup` ends with a green **AI AGENT BELL** success/trust banner (plain text when piped) and simpler English result lines. Tests cover the new config/flag paths and the banner.
- **1.0.6** — OpenCode 2.x ringing fix (1.0.5 was silent on 2.x): finished turns ring from `session.execution.succeeded` and failures from `session.execution.failed` (2.x no longer emits `session.idle`/`session.status`). The host runs several plugin instances per server, so dupe suppression now claims through an exclusive lock file (temp dir) — one bell per completion instead of four overlapping alarms. Subagent (Task-tool child) completions, busy transitions and `form.cancelled` stay silent. Verified live on opencode 2.0.32: complete/question/error each ring exactly once; child sessions ring nothing. Release gate added the same day so the bell can never silently regress again: `npm run ring-check` (live acceptance — real sessions, process-verified single alarms, subagent-silence proof; multiple full passes on the clean build).
- **1.0.5** — OpenCode 2.x support: the plugin now default-exports a V2 definition (`{ id, setup }`) and subscribes to the 2.x event stream (`ctx.event.subscribe`, payloads on `event.data`, `form.created` → question; `permission.asked` kept), fixing "Plugin must export a default definition with an id and an effect or setup function." The old V1 shape (named export returning an `event` hook) no longer loads on 2.x. Still works on opencode 1.18.29+ through the added `server()` entrypoint. npm plugin entry renamed to `index.mjs`. Verified live on opencode 2.0.32. Packaging hardening so this can never silently recur: `exports` map, `prepublishOnly` test gate, tarball-content check in the smoke suite, `npm run verify:opencode` live host check, and GitHub Actions CI + weekly opencode canary.
- **1.0.4** — No more mid-task false alarms (OpenCode): subagent (Task-tool child) completions stay silent, `session.status` rings on `idle` only (busy/retry silent), `tool.execute.before` rings for the `question` tool only, same-session double-fire (`session.idle` + `session.status`) rings once via cooldown, plus `permission.updated` support. Same guards in both the file-copy plugin and the npm plugin entry.
- **1.0.3** — Fixed total OpenCode silence: ESM single-export plugin entries, baked node binary spawn (never the host binary), `question.asked` mapped. Verified live on opencode 1.18.35.
- **1.0.2** — Default repeats 10 → 5; `test` rings the saved count; friendly CLI (bare number = `--times N`, filler words ignored); `--version` reads package.json; `setup` warns about foreign `-WindowStyle` plugins.
- **1.0.1** — Global click/key stop even when minimized; `-WindowStyle Hidden` removed.
- **1.0.0** — First public release.

---

## Support this project

`ai-agent-bell` is free and MIT-licensed, built and maintained in my own time. If it saved you a day of work — or your company ships it in production — you can back its maintenance:

[![Sponsor on GitHub](https://img.shields.io/badge/Sponsor-%E2%9D%A4-db61a2?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/hemant-rao)
&nbsp;
[![Star on GitHub](https://img.shields.io/github/stars/hemant-rao/ai-agent-bell?style=for-the-badge&logo=github&color=444)](https://github.com/hemant-rao/ai-agent-bell)

**[Become a sponsor](https://github.com/sponsors/hemant-rao)** — one-time or monthly, any amount.

Sponsorship funds bug fixes, new features and keeping the docs honest. Starring the repo and reporting issues helps just as much.

---

## Sponsor: Odio Book

Maintenance of this package is sponsored by **[Odio Book](https://odiobook.com)**, built by the same developer.

**[Odio Book](https://odiobook.com) is an all-in-one AI video & audio studio that runs in your browser** — describe the edit in plain English and it happens. No install, no watermarks, and your files never leave the tab.

| | |
| --- | --- |
| **[AI Video Editor](https://odiobook.com)** | Plain-English editing instead of a timeline |
| **[AI Subtitles](https://odiobook.com)** | Auto-generate and burn in subtitles |
| **[AI Scene Detection](https://odiobook.com)** | Find cuts, export clips, chapters or a cut list |
| **[AI Voice Generator](https://odiobook.com)** | Natural speech in 7 languages, plus text-to-speech |
| **[Voice Studio](https://odiobook.com)** | Multi-character scripts into finished audio |
| **Manual toolkit** | Trim, merge, convert, resize, compress, stabilize, add music |

**[Start free at odiobook.com](https://odiobook.com)**

If this package saved you time, the best thank-you is giving Odio Book a spin — it is what keeps this library maintained.

---

## Author & License

Made by **Hemant Rao**

- npm: https://www.npmjs.com/~mrhrao
- GitHub: https://github.com/hemant-rao/

Found a problem or want a feature? [Open an issue](https://github.com/hemant-rao/ai-agent-bell/issues).

MIT — see [LICENSE](./LICENSE).
