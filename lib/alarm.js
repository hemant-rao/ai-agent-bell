'use strict';

// Orchestrator: detector -> terminal + desktop + sound.
// All callers (CLI, opencode plugin) come through here.

const detectors = require('../detectors');
const config = require('./config');
const sound = require('../notifications/sound');
const desktop = require('../notifications/desktop');
const terminal = require('../notifications/terminal');

/**
 * @param {{ event?: string, times?: number, quiet?: boolean, keyStop?: boolean, stdinStop?: boolean }} opts
 *   keyStop: omitted -> the saved setting (config file), so every caller
 *   honours `ai-agent-bell config --key-stop off`.
 *   stdinStop: false for hosts that own the terminal (never touch stdin).
 * @returns Promise<{ event: string, times: number, stoppedEarly: boolean }>
 */
async function playAlarm(opts = {}) {
  const detector = detectors.byId(opts.event) || detectors.byId('complete');
  const n = config.resolveTimes(opts.times);
  const keyStop = typeof opts.keyStop === 'boolean' ? opts.keyStop : config.load().keyStop;
  if (!opts.quiet) terminal.announce(detector.title, n);
  terminal.bell(2);
  desktop.toast('AI Agent Bell', `${detector.title} — check your terminal`);
  const res = await sound.playSound(detector, n, { keyStop, stdinStop: opts.stdinStop });
  terminal.bell(1);
  return { event: detector.id, times: n, stoppedEarly: res.stoppedEarly };
}

// Backwards-compatible event map (same shape as before the detectors/ split).
const EVENTS = detectors.EVENTS;

module.exports = { playAlarm, EVENTS };
