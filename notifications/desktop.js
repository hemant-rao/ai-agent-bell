'use strict';

// Desktop channel: best-effort native toast next to the sound.
// Never throws and never blocks the alarm: the toast runs as a detached,
// fire-and-forget child, so a slow PowerShell module scan can never delay
// the sound or freeze a host process (the OpenCode plugin runs in-process).

const { spawn } = require('node:child_process');

function fire(cmd, args, env) {
  try {
    const child = spawn(cmd, args, {
      stdio: 'ignore',
      windowsHide: true,
      detached: true,
      env: env || process.env,
    });
    // A missing binary is an async 'error' event: swallow it, never crash.
    child.on('error', () => {});
    child.unref();
    return true;
  } catch (_) {
    return false;
  }
}

function toast(title, message) {
  const t = String(title);
  const m = String(message);
  try {
    if (process.platform === 'win32') {
      // BurntToast is optional; silently skipped when not installed.
      // Values travel as env vars, never interpolated into PowerShell code.
      return fire(
        'powershell',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          'if (Get-Module -ListAvailable -Name BurntToast) { New-BurntToastNotification -Text $env:AI_AGENT_BELL_TITLE, $env:AI_AGENT_BELL_MESSAGE }',
        ],
        { ...process.env, AI_AGENT_BELL_TITLE: t, AI_AGENT_BELL_MESSAGE: m }
      );
    }
    if (process.platform === 'darwin') {
      // Values are passed as script arguments (argv), never spliced into the
      // AppleScript source, so quotes in a message cannot break or inject.
      return fire('osascript', [
        '-e',
        'on run argv',
        '-e',
        'display notification (item 2 of argv) with title (item 1 of argv)',
        '-e',
        'end run',
        t,
        m,
      ]);
    }
    return fire('notify-send', ['--', t, m]);
  } catch (_) {
    /* toast is a bonus; the sound is the contract */
    return false;
  }
}

module.exports = { toast };
