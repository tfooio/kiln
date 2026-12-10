// Copies Studio plugin files the user picked into the Studio plugins folder. Never downloads, never overwrites, never runs anything.
const fs = require('node:fs');
const path = require('node:path');

const MAX = 64 * 1024 * 1024;
const okName = (n) => /^[\w .()'+&-]{1,120}\.rbxmx?$/i.test(n);

function looksLikeModel(file) { // binary models start with "<roblox!", XML ones with "<roblox"
  const fd = fs.openSync(file, 'r'); try { const b = Buffer.alloc(8); fs.readSync(fd, b, 0, 8, 0); return b.toString('latin1').startsWith('<roblox'); } finally { fs.closeSync(fd); }
}

function copyPlugins({ files, destDir }) {
  const copied = []; const skipped = [];
  fs.mkdirSync(destDir, { recursive: true });
  for (const f of files) {
    const name = path.basename(f);
    try {
      const st = fs.statSync(f);
      if (!st.isFile() || !okName(name) || st.size > MAX || !looksLikeModel(f)) { skipped.push({ name, why: 'not a Studio plugin file' }); continue; }
      const dest = path.join(destDir, name);
      if (fs.existsSync(dest)) { skipped.push({ name, why: 'already installed' }); continue; }
      fs.copyFileSync(f, dest, fs.constants.COPYFILE_EXCL); copied.push(name);
    } catch { skipped.push({ name, why: 'could not copy' }); }
  }
  return { copied, skipped };
}

module.exports = { copyPlugins };
