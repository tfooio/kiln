// Installs a pack of Claude skills straight from its public GitHub repo (the original source, never a copy of ours).
// Safe by construction: only folders named like skills that hold a SKILL.md, regular files only (no links), size and count caps,
// and a skill you already have is NEVER overwritten. What we added is recorded so Remove deletes only that.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const REPO = /^[a-z0-9][\w.-]{0,38}\/[\w.-]{1,100}$/i;
const NAME = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const LIMITS = { zip: 25 * 1024 * 1024, skillBytes: 8 * 1024 * 1024, totalBytes: 40 * 1024 * 1024, files: 400 };

function tarExtract(zip, dest) { // Windows 10+ ships bsdtar, which reads zip files; it refuses paths that climb out of dest
  const bin = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  return new Promise((resolve) => { const c = spawn(bin, ['-xf', zip, '-C', dest], { windowsHide: true, shell: false, stdio: 'ignore' }); c.on('error', () => resolve(false)); c.on('close', (code) => resolve(code === 0)); });
}

function walk(dir, out = { files: [], bytes: 0, bad: false }, rel = '') { // regular files and folders only
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) { out.bad = true; continue; }
    if (e.isDirectory()) walk(p, out, path.join(rel, e.name));
    else if (e.isFile()) { out.files.push(path.join(rel, e.name)); out.bytes += fs.statSync(p).size; }
    else out.bad = true;
  }
  return out;
}

const manifestFile = (skillsDir) => path.join(skillsDir, '.kiln-skillpacks.json');
const readManifest = (skillsDir) => { try { const m = JSON.parse(fs.readFileSync(manifestFile(skillsDir), 'utf8')); return m && typeof m === 'object' ? m : {}; } catch { return {}; } };
const writeManifest = (skillsDir, m) => { fs.mkdirSync(skillsDir, { recursive: true }); const t = manifestFile(skillsDir) + '.tmp'; fs.writeFileSync(t, JSON.stringify(m)); fs.renameSync(t, manifestFile(skillsDir)); };

async function installSkillPack(entry, { configDir = path.join(os.homedir(), '.claude'), fetchImpl = globalThis.fetch, extract = tarExtract } = {}) {
  if (!REPO.test(String(entry.repo))) return { ok: false, message: 'Not a valid repository.' };
  const skillsDir = path.join(configDir, 'skills');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'kiln-skills-'));
  try {
    const res = await fetchImpl(`https://codeload.github.com/${entry.repo}/zip/refs/heads/main`, { credentials: 'omit', signal: AbortSignal.timeout(60000) });
    if (!res.ok) return { ok: false, message: `GitHub answered ${res.status}.` };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > LIMITS.zip) return { ok: false, message: 'The download is bigger than expected, so Kiln stopped.' };
    const zip = path.join(work, 'pack.zip'); fs.writeFileSync(zip, buf);
    const out = path.join(work, 'x'); fs.mkdirSync(out);
    if (!(await extract(zip, out))) return { ok: false, message: 'Could not unpack the download.' };
    const top = fs.readdirSync(out, { withFileTypes: true }).filter((d) => d.isDirectory());
    const root = top.length === 1 ? path.join(out, top[0].name, entry.path || 'skills') : null;
    if (!root || !fs.existsSync(root)) return { ok: false, message: 'That repository has no skills folder.' };
    const added = []; const skipped = []; let total = 0;
    fs.mkdirSync(skillsDir, { recursive: true });
    const found = []; // skills/<name>/SKILL.md, or one level deeper: skills/<library>/<name>/SKILL.md
    for (const d of fs.readdirSync(root, { withFileTypes: true })) {
      if (!d.isDirectory() || !NAME.test(d.name)) continue;
      const src = path.join(root, d.name);
      if (fs.existsSync(path.join(src, 'SKILL.md'))) { found.push({ name: d.name, src }); continue; }
      for (const e of fs.readdirSync(src, { withFileTypes: true })) if (e.isDirectory() && NAME.test(e.name) && fs.existsSync(path.join(src, e.name, 'SKILL.md'))) found.push({ name: e.name, src: path.join(src, e.name) });
    }
    for (const { name, src } of found.slice(0, 100)) {
      const d = { name };
      const dest = path.join(skillsDir, d.name);
      if (fs.existsSync(dest)) { skipped.push(d.name); continue; }
      const w = walk(src);
      if (w.bad || w.files.length > LIMITS.files || w.bytes > LIMITS.skillBytes || total + w.bytes > LIMITS.totalBytes) { skipped.push(d.name); continue; }
      total += w.bytes;
      for (const f of w.files) { const to = path.join(dest, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(src, f), to, fs.constants.COPYFILE_EXCL); }
      added.push(d.name);
    }
    if (added.length) { const m = readManifest(skillsDir); m[entry.id] = [...new Set([...(m[entry.id] || []), ...added])]; writeManifest(skillsDir, m); }
    const msg = `Added ${added.length} skill${added.length === 1 ? '' : 's'}.${skipped.length ? ` Kept your existing ${skipped.length}: ${skipped.slice(0, 12).join(', ')}${skipped.length > 12 ? '...' : ''}.` : ''}`;
    return { ok: added.length > 0 || skipped.length > 0, message: added.length ? msg : `Nothing new to add. ${msg}` };
  } catch { return { ok: false, message: 'Could not download or install the skills.' };
  } finally { try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* temp only */ } }
}

function removeSkillPack(entry, { configDir = path.join(os.homedir(), '.claude') } = {}) {
  const skillsDir = path.join(configDir, 'skills'); const m = readManifest(skillsDir); let n = 0;
  for (const name of m[entry.id] || []) {
    if (!NAME.test(name)) continue;
    const dir = path.join(skillsDir, name);
    if (fs.existsSync(path.join(dir, 'SKILL.md'))) { fs.rmSync(dir, { recursive: true, force: true }); n++; } // only skills this pack added
  }
  delete m[entry.id]; writeManifest(skillsDir, m);
  return { ok: true, message: `Removed ${n} skill${n === 1 ? '' : 's'} that Kiln added. Your own are untouched.` };
}

module.exports = { installSkillPack, removeSkillPack, readManifest };
