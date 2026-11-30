'use strict';

// Sound channel: plays the detector's pattern N times.
//
// Early stop (best experience) — works even when the terminal is minimized
// or another app has focus:
//   - ANY mouse click or ANY common keypress stops the alarm via a dedicated
//     watcher process polling user32.GetAsyncKeyState every 50ms. It also
//     reports keys pressed since the previous poll, so even a 50ms tap is
//     caught. The watcher races the beep loop; whichever finishes first wins
//     and the other is killed.
//   - When the terminal itself has focus, a keypress additionally kills the
//     beep process instantly through a stdin listener (no TTY => skipped, so
//     piped hook input is never disturbed).
//   - Otherwise all N rounds play and it stops by itself.
//
// Nothing here can hide or minimize any window: children are spawned with
// windowsHide (no console of their own) and never touch other windows.

// Module object (not a destructured spawn) so the silent tests can stub it.
const cp = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const terminal = require('./terminal');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Run a command; never rejects. Resolves { ok, code }. */
function runCmd(cmd, args, timeoutMs = 15000, onSpawn) {
  return new Promise((resolve) => {
    let child;
    try {
      child = cp.spawn(cmd, args, { stdio: 'ignore', windowsHide: true });
      if (typeof onSpawn === 'function') onSpawn(child);
    } catch (_) {
      resolve({ ok: false, code: -1, spawnError: true });
      return;
    }
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch (_) {}
      resolve({ ok: false, code: -1, child });
    }, timeoutMs);
    child.on('error', () => {
      clearTimeout(timer);
      resolve({ ok: false, code: -1, child, spawnError: true });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, code, child });
    });
  });
}

/**
 * One audible round for the detector on non-Windows platforms.
 * (Windows runs the whole loop in a single PowerShell process instead —
 * see buildWindowsLoop — so there is only one slow process startup.)
 * @returns Promise<'stop'|'done'> — 'stop' is unused off-Windows, kept for shape.
 */
async function playRound(detector, platform, onSpawn) {
  const freq = Number(detector.freq) || 1000;
  const alt = Number(detector.freqAlt) || freq;

  if (platform === 'win32') {
    // Single-round path is intentionally unsupported here; playSound uses
    // buildWindowsLoop for all rounds in one process. Fall through to a bell
    // so direct callers still hear something.
    terminal.bell(detector.pattern === 'double' ? 2 : 1);
    await sleep(800);
    return 'done';
  }

  if (platform === 'darwin') {
    const r = await runCmd('afplay', [`/System/Library/Sounds/${detector.sounds.mac}`], 12000, onSpawn);
    if (!r.ok) {
      terminal.bell(detector.pattern === 'double' ? 2 : 1);
      await sleep(800);
    }
    return 'done';
  }

  // Linux / others: PulseAudio -> PipeWire -> libcanberra -> beep -> bell.
  const file = `/usr/share/sounds/freedesktop/stereo/${detector.sounds.linux}`;
  const soundId = String(detector.sounds.linux).replace(/\.[a-z0-9]+$/i, '');
  const players = [
    ['paplay', [file]],
    ['pw-play', [file]],
    ['canberra-gtk-play', ['-i', soundId]],
  ];
  const tries =
    detector.pattern === 'urgent' ? [...players, ['beep', ['-f', String(freq), '-l', '280']]] : players;
  for (const [cmd, args] of tries) {
    const r = await runCmd(cmd, args, 8000, onSpawn);
    if (r.ok) {
      if (detector.pattern === 'urgent') {
        const r2 = await runCmd('beep', ['-f', String(alt), '-l', '280'], 8000, onSpawn);
        if (!r2.ok) terminal.bell(1);
      }
      return 'done';
    }
  }
  try {
    const r = await runCmd(
      'beep',
      detector.pattern === 'double'
        ? ['-f', String(freq), '-l', '220', '-n', '-f', String(freq), '-l', '220']
        : ['-f', String(freq), '-l', '700'],
      8000,
      onSpawn
    );
    if (!r.ok) throw new Error('no beep');
  } catch (_) {
    terminal.bell(detector.pattern === 'double' ? 2 : 1);
    await sleep(800);
  }
  return 'done';
}

/** Arm "press any key to stop". Returns a disarm function. No-op without a TTY.
 * `stdin` is a parameter (default: process.stdin) so the wiring is unit-testable.
 */
function armKeyStop(state, stdin = process.stdin) {
  if (!state.keyStop || state.stdinStop === false || !stdin || !stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    return () => {};
  }
  const onData = () => {
    state.stop = true;
    for (const c of state.children || []) {
      try {
        c.kill();
      } catch (_) {}
    }
  };
  try {
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', onData);
  } catch (_) {
    return () => {};
  }
  return () => {
    try {
      stdin.removeListener('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
    } catch (_) {}
  };
}

/**
 * Build ONE PowerShell script that plays all N rounds in a single process
 * (one slow startup instead of one per round). It only beeps — stopping is
 * the watcher's job (see buildWindowsWatcher), so blocking beeps can never
 * hide a click.
 */
function buildWindowsLoop(detector, n) {
  const freq = Number(detector.freq) || 1000;
  const alt = Number(detector.freqAlt) || freq;
  const round =
    detector.pattern === 'urgent'
      ? `[console]::beep(${freq},280); [console]::beep(${alt},280); Start-Sleep -Milliseconds 150`
      : detector.pattern === 'double'
        ? `[console]::beep(${freq},220); Start-Sleep -Milliseconds 150; [console]::beep(${freq},220); Start-Sleep -Milliseconds 350`
        : detector.pattern === 'slow'
          ? `[console]::beep(${freq},700); Start-Sleep -Milliseconds 600`
          : `[console]::beep(${freq},700); Start-Sleep -Milliseconds 200`;
  return `for ($i=0; $i -lt ${n}; $i++) { ${round} }`;
}

/** Length of one Windows round in ms (same numbers as buildWindowsLoop). */
function roundMs(detector) {
  if (detector.pattern === 'urgent') return 280 + 280 + 150;
  if (detector.pattern === 'double') return 220 + 150 + 220 + 350;
  if (detector.pattern === 'slow') return 700 + 600;
  return 700 + 200;
}

/** WSL runs Linux, but the speakers belong to Windows: use its PowerShell. */
function isWsl() {
  if (process.platform !== 'linux') return false;
  if (process.env.WSL_DISTRO_NAME || process.env.WSL_INTEROP) return true;
  try {
    return /microsoft/i.test(os.release()) || /microsoft/i.test(fs.readFileSync('/proc/version', 'utf8'));
  } catch (_) {
    return false;
  }
}

/**
 * Build a tiny watcher that exits with code 7 the moment the user clicks
 * ANY mouse button or presses ANY common key — ANYWHERE, even when the
 * terminal is minimized or another app has focus. Zero dependencies:
 * user32.GetAsyncKeyState also reports keys pressed since the previous poll,
 * so even a 50ms tap between two 50ms polls is caught.
 */
function buildWindowsWatcher() {
  // 1,2,4 mouse L/R/M · 8 Back · 9 Tab · 13 Enter · 27 Esc · 32 Space ·
  // 48-57 digits · 65-90 A-Z · 112-123 F1-F12
  const keys = [1, 2, 4, 8, 9, 13, 27, 32];
  for (let k = 48; k <= 57; k++) keys.push(k);
  for (let k = 65; k <= 90; k++) keys.push(k);
  for (let k = 112; k <= 123; k++) keys.push(k);
  return [
    'Add-Type -MemberDefinition \'[DllImport("user32.dll")] public static extern int GetAsyncKeyState(int vKey);\' -Name AiBellWatch -Namespace AiBell',
    `$keys = @(${keys.join(',')})`,
    // Prime once so clicks/keys from BEFORE the alarm don't stop it instantly.
    'foreach ($k in $keys) { [AiBell.AiBellWatch]::GetAsyncKeyState($k) | Out-Null }',
    'while ($true) { foreach ($k in $keys) { if ([AiBell.AiBellWatch]::GetAsyncKeyState($k) -ne 0) { exit 7 } }; Start-Sleep -Milliseconds 50 }',
  ].join('; ');
}

/**
 * Play the detector's sound `times` times.
 * @param {object} detector from detectors/
 * @param {number} times how many rounds (already validated by lib/config)
 * @param {{ keyStop?: boolean, stdinStop?: boolean }} opts
 *   keyStop false: no early stop at all (no global watcher, no stdin listener).
 *   stdinStop false: keep the global watcher but never touch stdin — for
 *   hosts that own the terminal (the OpenCode TUI).
 * @returns Promise<{ played: number, stoppedEarly: boolean }>
 */
async function playSound(detector, times, opts = {}) {
  const n = Math.min(60, Math.max(1, Math.floor(Number(times) || 1)));
  const platform = process.platform;
  const state = { stop: false, children: [], keyStop: opts.keyStop !== false, stdinStop: opts.stdinStop !== false };
  const disarm = armKeyStop(state);
  const track = (c) => {
    if (c) state.children.push(c);
  };
  const killAll = () => {
    for (const c of state.children) {
      try {
        c.kill();
      } catch (_) {}
    }
    state.children = [];
  };
  try {
    // Windows PowerShell first, then PowerShell 7 (pwsh) on machines where
    // the inbox one is missing. WSL borrows the Windows host's PowerShell.
    const psBins = platform === 'win32' ? ['powershell', 'pwsh'] : isWsl() ? ['powershell.exe'] : [];
    for (const bin of psBins) {
      // Beeps and watching run in PARALLEL: a blocking beep can never hide
      // a click, and both die the moment either finishes.
      const budget = n * 3000 + 20000;
      const beepP = runCmd(
        bin,
        ['-NoProfile', '-NonInteractive', '-Command', buildWindowsLoop(detector, n)],
        budget,
        track
      ).then((r) => ({ side: 'beep', r }));
      const watchP = state.keyStop
        ? runCmd(bin, ['-NoProfile', '-NonInteractive', '-Command', buildWindowsWatcher()], budget, track).then(
            (r) => ({ side: 'watch', r })
          )
        : new Promise(() => {}); // watcher off: only the beep loop can finish
      let first = await Promise.race([beepP, watchP]);
      if (first.side === 'watch' && first.r.spawnError) first = await beepP;
      killAll();
      if (first.side === 'beep' && first.r.spawnError) continue; // this PowerShell is missing: try the next
      // Bounded wait for the killed children; an unref'd timer can never keep
      // the process alive after they are gone.
      await Promise.race([
        Promise.allSettled(state.keyStop ? [beepP, watchP] : [beepP]),
        new Promise((r) => {
          const t = setTimeout(r, 3000);
          if (t && typeof t.unref === 'function') t.unref();
        }),
      ]);
      const stopped = (first.side === 'watch' && first.r.code === 7) || state.stop;
      return { played: stopped ? 0 : n, stoppedEarly: stopped };
    }
    // No PowerShell at all on Windows (rare): the per-round path below falls
    // back to terminal bells. Elsewhere it plays the native players.
    let played = 0;
    for (let i = 0; i < n; i++) {
      if (state.stop) break;
      // One round; the live child is tracked so a keypress kills it mid-beep.
      const outcome = await playRound(detector, platform, track);
      if (outcome === 'stop' || state.stop) {
        state.stop = state.stop || outcome === 'stop';
        break;
      }
      played++;
      if (i === n - 1) break;
      await sleep(detector.gapMs || 200);
    }
    return { played, stoppedEarly: state.stop };
  } finally {
    killAll();
    disarm();
  }
}

module.exports = { playSound, playRound, buildWindowsLoop, buildWindowsWatcher, armKeyStop, roundMs, isWsl };
