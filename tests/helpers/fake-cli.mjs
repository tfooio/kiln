// Records its arguments (one JSON line per call) and fails when any argument is FAILME.
import fs from 'node:fs';
const args = process.argv.slice(2);
if (process.env.FAKE_LOG) fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify(args) + '\n');
if (args.some((a) => a.includes('FAILME'))) { console.error('it failed'); process.exit(1); }
console.log('ok');
