// A small persistent task queue. Runs up to `limit` at once, honours a gate (usage cap), never reruns tasks after a restart.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { start, kill } = require('./run');

const MAX_KEEP = 200;

function createQueue({ file, limit = () => 2, canStart = () => true, launch = start, projectDir, claude, onFinish, onLimits, onTask }) {
  let tasks = [];
  try { tasks = JSON.parse(fs.readFileSync(file, 'utf8')).tasks || []; } catch { /* first run */ }
  for (const t of tasks) if (t.status === 'running') { t.status = 'interrupted'; t.note = 'Kiln was closed while this ran. Its session may still have finished; check the Agents page.'; }
  const live = new Map(); // id -> child

  const save = () => {
    tasks = tasks.slice(-MAX_KEEP);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify({ tasks }, null, 2)); fs.renameSync(tmp, file);
  };

  function pump() {
    while (live.size < limit() && canStart()) {
      const t = tasks.find((x) => x.status === 'queued');
      if (!t) return;
      const cwd = projectDir(t.projectIndex);
      if (!cwd) { t.status = 'failed'; t.note = 'That project is no longer in Kiln.'; continue; }
      t.status = 'running'; t.startedAt = Date.now();
      let run;
      try { run = launch({ ...claude(), cwd, task: t.text, sessionId: t.sessionId, resume: t.resume, model: t.model, mode: t.mode }); }
      catch (e) { t.status = 'failed'; t.note = e.message; continue; }
      live.set(t.id, run.child);
      run.done.then((r) => {
        live.delete(t.id);
        if (t.status === 'cancelled') { save(); pump(); return; }
        t.finishedAt = Date.now();
        if (r.error || r.code !== 0) { t.status = 'failed'; t.note = r.error || `Claude Code exited with code ${r.code}.`; }
        else if (r.result?.isError) { t.status = 'failed'; t.note = `Claude Code reported an error (${r.result.subtype || 'unknown'}).`; }
        else if (r.result?.denials > 0 && t.purpose !== 'retro') { t.status = 'needs-input'; t.note = `${r.result.denials} action(s) were refused by the permission mode${r.result.denied?.length ? ` (${r.result.denied.join(', ')})` : ''}. Re-run in Edit mode or do it yourself.`; }
        else t.status = 'done';
        if (onTask && t.purpose !== 'retro') { try { onTask(t); } catch { /* best effort */ } }
        if (r.limits && onLimits) { try { onLimits(r.limits); } catch { /* best effort */ } }
        if (t.purpose && onFinish) { try { onFinish(t, r); } catch { /* a bad hook must not stop the queue */ } }
        save(); pump();
      });
    }
  }

  return {
    add({ projectIndex, text, model = 'sonnet', mode = 'plan', area = null, name = null, resumeId = null, purpose = null }) {
      const clean = String(text ?? '').trim();
      if (!clean) throw new Error('Write a task first.');
      if (clean.length > 8000) throw new Error('That task is too long (8000 characters max).');
      const t = { id: crypto.randomUUID(), projectIndex, text: clean, model, mode, area, name: name ? String(name).slice(0, 40) : null,
        sessionId: resumeId || crypto.randomUUID(), resume: Boolean(resumeId), status: 'queued', createdAt: Date.now(), purpose };
      tasks.push(t); save(); pump(); save();
      return t;
    },
    cancel(id) {
      const t = tasks.find((x) => x.id === id);
      if (!t) return false;
      if (t.status === 'queued') { t.status = 'cancelled'; save(); return true; }
      if (t.status === 'running') { t.status = 'cancelled'; t.finishedAt = Date.now(); kill(live.get(id)); save(); pump(); return true; }
      return false;
    },
    list: () => tasks.map((t) => ({ ...t })),
    pump,
    running: () => live.size,
  };
}

module.exports = { createQueue };
