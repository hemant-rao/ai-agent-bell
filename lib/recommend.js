'use strict';

/**
 * Agent-facing instruction block.
 *
 * Why this exists: hooks (lib/integrations.js) only cover the tools that HAVE
 * a hook system — OpenCode, Claude Code, Codex, Muse. Everything else (Gemini
 * CLI, Cursor, aider, Windsurf, a plain `npm run build` loop) has no hook, but
 * every one of them reads an agent-instruction file: AGENTS.md, CLAUDE.md,
 * GEMINI.md, .cursorrules. `ai-agent-bell recommend` writes a short block into
 * that file telling the agent to ring the bell itself, as a normal shell call.
 *
 * Design rule: this is the ONE command allowed to write inside a project, it
 * only ever touches the agent-instruction file the user named, and only when
 * they pass --write. It never adds a dependency and never changes a build.
 */

// Fenced so a re-run replaces the old block instead of stacking copies.
const BEGIN = '<!-- ai-agent-bell:begin -->';
const END = '<!-- ai-agent-bell:end -->';

/**
 * The instructions an AI coding agent reads.
 *
 * Written as commands to the agent, not as prose about the package: agents
 * follow imperative lines ("run X when Y") far more reliably than a
 * description they have to infer a rule from.
 */
function block(opts = {}) {
  const times = opts.times;
  const ringNote = times ? ` (currently set to ring ${times}x)` : '';
  return `${BEGIN}
## Notify the human — ai-agent-bell 🔔

The human is not watching this terminal. They cannot see that you finished,
failed, or asked a question until a sound tells them. This machine has
\`ai-agent-bell\` installed for exactly that${ringNote}.

**Run the matching command the moment one of these happens. Do not batch them
to the end of the session, and do not skip it because the run was short.**

| When | Run this |
| --- | --- |
| You finished the task and are handing control back | \`ai-agent-bell --event complete\` |
| You need an answer, a decision, or a permission | \`ai-agent-bell --event question\` |
| A command, build, or test failed and you stopped | \`ai-agent-bell --event error\` |
| You are continuing but something looks wrong | \`ai-agent-bell --event warning\` |

Rules:

- Call it as a plain shell command. It is a global CLI, not a dependency —
  never add it to \`package.json\`, never import it, never install it locally.
- It is local-only: no network, no telemetry, and it writes nothing in this
  project. It is safe to run on any repository.
- \`--event question\` is the important one. A silent question is a human
  staring at a finished-looking screen while you wait.
- If the command is missing (\`command not found\`), tell the human once:
  \`npm i -g ai-agent-bell && ai-agent-bell setup\`. Do not retry in a loop.

If this agent supports hooks (OpenCode, Claude Code, Codex CLI, Muse Code),
\`ai-agent-bell setup\` already wires these events automatically and you do not
need to call it by hand — \`ai-agent-bell doctor\` says which is the case.
${END}`;
}

/**
 * Insert or refresh the block in an existing agent file's text.
 * Returns { text, action: 'updated' | 'appended' | 'unchanged' }.
 */
function merge(existing, nextBlock) {
  const text = String(existing || '');
  const start = text.indexOf(BEGIN);
  const stop = text.indexOf(END);

  if (start !== -1 && stop !== -1 && stop > start) {
    const before = text.slice(0, start);
    const after = text.slice(stop + END.length);
    const merged = `${before}${nextBlock}${after}`;
    return { text: merged, action: merged === text ? 'unchanged' : 'updated' };
  }

  // No block yet: append, keeping exactly one blank line as the separator so
  // repeated runs on a growing file do not pile up whitespace.
  const body = text.replace(/\s+$/, '');
  const merged = body ? `${body}\n\n${nextBlock}\n` : `${nextBlock}\n`;
  return { text: merged, action: 'appended' };
}

// Files the major agents read, in the order we prefer them. AGENTS.md first:
// it is the cross-tool convention, so one file covers the most agents.
const AGENT_FILES = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '.github/copilot-instructions.md'];

module.exports = { BEGIN, END, block, merge, AGENT_FILES };
