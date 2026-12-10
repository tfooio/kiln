// Entry for `ELECTRON_RUN_AS_NODE=1 Kiln.exe hook-cli.js`: Node mode has real stdin, the GUI exe does not on Windows.
const path = require('node:path');
const { run } = require('./hook-main');
const base = process.env.KILN_DATA_DIR || path.join(process.env.APPDATA || '', 'Kiln');
run(path.join(base, 'events.jsonl')).then(() => process.exit(0));
