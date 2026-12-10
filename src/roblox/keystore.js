// Stores the user's Roblox API key encrypted with the OS (Electron safeStorage / Windows DPAPI). Never written in plain text, never sent to the page.
const fs = require('node:fs');
const path = require('node:path');

const VALID = /^[\x21-\x7e]{20,4096}$/; // printable, no spaces; Roblox Open Cloud keys are long (well over 600 characters)

function createKeystore({ file, safeStorage }) {
  const ok = () => { try { return Boolean(safeStorage?.isEncryptionAvailable()); } catch { return false; } };
  return {
    available: ok,
    has: () => fs.existsSync(file),
    set(key) {
      const k = String(key ?? '').trim();
      if (!VALID.test(k)) return { ok: false, error: 'That does not look like an API key.' };
      if (!ok()) return { ok: false, error: 'This PC cannot encrypt the key, so Kiln will not store it.' };
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = file + '.tmp'; fs.writeFileSync(tmp, safeStorage.encryptString(k)); fs.renameSync(tmp, file);
      return { ok: true };
    },
    get() { try { return ok() ? safeStorage.decryptString(fs.readFileSync(file)) : null; } catch { return null; } },
    clear() { try { fs.rmSync(file, { force: true }); } catch { /* already gone */ } },
  };
}

module.exports = { createKeystore, VALID };
