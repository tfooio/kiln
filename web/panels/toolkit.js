import { h } from '../lib/dom.js';
import { flash } from '../lib/toast.js';
import { pills } from '../lib/pills.js';
import { confirmDialog } from '../lib/dialog.js';
import { fmtInt, plural } from '../lib/format.js';

let data = null; const busy = new Map(); const results = new Map(); let loading = false;
const refresh = () => window.dispatchEvent(new Event('kiln:refresh'));

async function load(done) {
  if (loading) return; loading = true;
  try { data = await window.workbench.toolkitGet(); } finally { loading = false; }
  done();
}

const verb = (it) => (it.kind === 'mcp' ? 'server' : it.kind === 'skills' ? 'skill pack' : 'plugin');

async function act(it, install) {
  const warn = it.kind === 'mcp'
    ? 'An MCP server runs code or talks to a remote service with whatever access you give it. Only add servers you trust.'
    : it.kind === 'skills'
      ? 'Skills are instructions Claude follows, written by someone else. Kiln downloads them from the source above, never replaces a skill you already have, and Remove deletes only what it added.'
      : 'Plugins can run code and hooks on your PC. Only install ones you trust.';
  const ok = await confirmDialog({ title: `${install ? 'Install' : 'Remove'} ${it.name}?`, yes: install ? 'Install' : 'Remove', body: [
    h('p', {}, `${install ? (it.kind === 'skills' ? 'Kiln will download and add' : 'Kiln will ask Claude Code to add') : (it.kind === 'skills' ? 'Kiln will remove' : 'Kiln will ask Claude Code to remove')} the ${verb(it)} "${it.name}"${install ? ` from ${it.source}` : ''}.`),
    install && h('p', {}, warn), h('p', {}, 'It takes effect in new Claude Code sessions.')].filter(Boolean) });
  if (!ok) return;
  busy.set(it.id, install ? 'Installing…' : 'Removing…'); results.delete(it.id); refresh();
  const r = await (install ? window.workbench.toolkitInstall(it.id) : window.workbench.toolkitRemove(it.id));
  busy.delete(it.id);
  if (!r.ok) { results.set(it.id, r.message || 'Failed.'); flash('error', r.message || 'Failed.'); } else flash('good', r.message || (install ? 'Installed.' : 'Removed.'));
  data = null; refresh();
}

let bulk = false;
async function installAll(list) {
  const ok = await confirmDialog({ title: `Install ${list.length} plugins?`, yes: 'Install all', body: [
    h('p', {}, 'Kiln will ask Claude Code to add each of these, one after another. This can take a few minutes.'), h('p', { class: 'dim' }, list.map((i) => i.name).join(', ')),
    h('p', {}, 'Plugins can run code and hooks on your PC. Only install ones you trust. They take effect in new Claude Code sessions.')] });
  if (!ok) return;
  bulk = true; const failed = []; let done = 0; refresh();
  for (const it of list) {
    flash('idle', `Installing ${it.name} (${done + 1} of ${list.length})...`); busy.set(it.id, 'Installing…'); refresh();
    let r; try { r = await window.workbench.toolkitInstall(it.id); } catch { r = { ok: false, message: 'Failed.' }; }
    busy.delete(it.id); if (r.ok) done++; else { failed.push(it.name); results.set(it.id, r.message || 'Failed.'); }
  }
  bulk = false; data = null; refresh();
  failed.length ? flash('error', `Installed ${done} of ${list.length}. Failed: ${failed.join(', ')}.`) : flash('good', `Installed ${done} plugins. Start a new Claude Code session to use them.`);
}

async function importFlow() {
  const r = await window.workbench.toolkitImport();
  if (r.canceled) return;
  if (!r.ok) { await confirmDialog({ title: 'Cannot import', yes: 'OK', no: 'Close', body: [h('p', {}, r.message || 'That file could not be read.')] }); return; }
  const boxes = r.items.map((i) => h('input', { type: 'checkbox', checked: i.status === 'missing' && i.reviewed, disabled: i.status !== 'missing', 'aria-label': i.label }));
  const rows = r.items.map((i, n) => h('label', { class: 'import-row' }, boxes[n],
    h('span', {}, h('b', {}, i.label), i.status !== 'missing' && h('span', { class: 'dim' }, ' · already installed'), !i.reviewed && h('span', { class: 'unreviewed' }, ' · not in Kiln’s list'), h('div', { class: 'mono dim' }, i.source))));
  const go = await confirmDialog({ title: `Install from this setup file?`, yes: 'Install selected', body: [
    h('p', {}, r.items.length ? 'Tick what you want. Items that are not in Kiln’s reviewed list are unticked: only tick them if you know and trust the source. They run code on your PC.' : 'Nothing in that file can be installed.'),
    ...rows, ...r.rejected.map((m) => h('p', { class: 'dim' }, m))] });
  if (!go) return;
  const keys = r.items.filter((_, n) => boxes[n].checked).map((i) => i.key);
  if (!keys.length) return;
  const out = await window.workbench.toolkitImportInstall(keys);
  const failed = out.results.filter((x) => !x.ok);
  await confirmDialog({ title: 'Done', yes: 'OK', no: 'Close', body: [h('p', {}, `${out.results.length - failed.length} installed${failed.length ? `, ${failed.length} failed` : ''}. New Claude Code sessions will pick them up.`), ...failed.map((f) => h('p', { class: 'dim' }, `${f.key}: ${f.message}`))] });
  data = null; refresh();
}

function summary(project) {
  const t = project.toolkit;
  if (!t) return [];
  return [{ key: 'toolkit', label: 'Toolkit installed', home: false, num: t.installed, fmt: fmtInt, series: [], note: `of ${t.total} recommended plugins and servers`,
    help: 'Recommended Claude Code plugins, skills and MCP servers, with one-click install. Open it to install, remove, or share your setup with a friend.' }];
}

function detail() {
  const root = h('div', {});
  const paint = () => {
    if (!data) { root.replaceChildren(h('p', { class: 'dim' }, 'Loading…')); load(paint); return; }
    const f = { all: () => true, roblox: (i) => i.tags.includes('roblox'), claude: (i) => !i.tags.includes('roblox'), installed: (i) => i.status !== 'missing', missing: (i) => i.status === 'missing' };
    const opts = [['all', 'All'], ['roblox', 'Roblox'], ['claude', 'Claude'], ['installed', 'Installed'], ['missing', 'Not installed']].map(([key, label]) => ({ key, label, count: data.items.filter(f[key]).length }));
    const bar = pills('toolkit', opts, paint);
    const rows = data.items.filter(f[bar.current]).map((it) => h('div', { class: 'tk-row' },
      h('div', { class: 'tk-main' }, h('div', { class: 'tk-name' }, it.name, h('span', { class: 'agent-tag mono' }, it.kind === 'mcp' ? 'server' : it.kind === 'skills' ? 'skills' : 'plugin')),
        h('div', { class: 'dim' }, it.blurb), h('div', { class: 'mono dim tk-src' }, it.source), it.credit && h('div', { class: 'dim' }, `Credit: ${it.credit}`),
        results.has(it.id) && h('div', { class: 'set-status', 'data-status': 'error' }, results.get(it.id))),
      h('div', { class: 'tk-act' }, it.status !== 'missing' && h('span', { class: 'tk-state' }, it.status === 'disabled' ? 'Installed, off' : 'Installed'),
        h('button', { class: 'btn' + (it.status === 'missing' ? ' primary' : ''), type: 'button', disabled: Boolean(busy.get(it.id)) || !data.claudeFound, onclick: () => act(it, it.status === 'missing') }, busy.get(it.id) || (it.status === 'missing' ? 'Install' : 'Remove')))));
    root.replaceChildren(...[
      !data.claudeFound && h('div', { class: 'panel set' }, h('p', { class: 'dim' }, 'Claude Code was not found on this PC. Install it and sign in first.')),
      h('div', { class: 'set-actions tk-top' }, (() => { const todo = data.items.filter((i) => i.kind === 'plugin' && i.status === 'missing'); return todo.length ? h('button', { class: 'btn primary', type: 'button', disabled: bulk || !data.claudeFound, onclick: () => installAll(todo) }, bulk ? 'Installing…' : `Install all plugins (${todo.length})`) : null; })(), h('button', { class: 'btn', type: 'button', onclick: async () => { const r = await window.workbench.toolkitExport(); if (r.ok) results.set('_export', `Saved ${plural(r.count, 'item')}.`); refresh(); } }, 'Export my setup'),
        h('button', { class: 'btn', type: 'button', onclick: importFlow }, 'Import a setup'), results.has('_export') && h('span', { class: 'dim' }, results.get('_export'))),
      bar.el, h('div', { class: 'panel tk-list' }, rows.length ? rows : h('div', { class: 'empty' }, 'Nothing here.')),
      data.skills.length ? h('p', { class: 'dim' }, `Local skills on this PC (read only, shared through their original sources, not copied): ${data.skills.length}.`) : null].filter(Boolean));
  };
  paint();
  return root;
}

export default {
  id: 'toolkit', nav: 'Toolkit', tag: 'claude', icon: 'box', title: 'Claude · Toolkit',
  blurb: 'Recommended plugins, skills and MCP servers for Roblox and Claude work. Install in a click, or share your setup with a friend.',
  empty: '', source: 'toolkit', file: '', summary, detail,
};
