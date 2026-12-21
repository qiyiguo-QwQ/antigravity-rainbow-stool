const fs = require('fs');
const os = require('os');
const path = require('path');

const state = process.argv[2] === 'working' ? 'working' : 'idle';
const eventName = process.argv[3] || '';

// Override with STOOL_PET_STATE_FILE if you cloned the project elsewhere
const stateFile =
  process.env.STOOL_PET_STATE_FILE ||
  path.join(os.homedir(), '.gemini', 'antigravity', 'scratch', 'plastic-stool-pet', 'state.json');

try {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify({ state, ts: Date.now() }), 'utf8');
} catch (_) {
  // Never interfere with Antigravity execution
}

if (eventName === 'PreToolUse' || eventName === 'Stop') {
  process.stdout.write('{"decision":"allow"}\n');
} else {
  process.stdout.write('{}\n');
}
