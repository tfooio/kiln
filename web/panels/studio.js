import { h } from '../lib/dom.js';
import { confirmDialog } from '../lib/dialog.js';
import { flash } from '../lib/toast.js';

const wb = () => window.workbench;
const refresh = () => window.dispatchEvent(new Event('kiln:refresh'));
let importMsg = null;
let res = null; let forIndex = -1; let loading = false; let copied = '';

async function load(index, done) {
  if (loading) return; loading = true;
  try { res = await wb().studioCheck(index); forIndex = index; } finally { loading = false; }
  done();
}
const CMD = 'claude mcp add --scope user Roblox_Studio -- cmd.exe /c "%LOCALAPPDATA%\\Roblox\\mcp.bat"';
const PLUGINS = [
  { key: 'framewisp', name: 'Framewisp', fn: 'FramewispMCP', use: 'Figma design to Roblox UI, plus layout fixes.' },
  { key: 'vfx', name: 'VFX Studio', fn: 'VFXStudioMCP', use: 'Particle effects with textures, curves and preview.' },
  { key: 'moon', name: 'Moon Animator 2', fn: 'MoonAnimatorMCP', use: 'Character animation with pose keys.' },
  { key: 'eclipse', name: 'Eclipse Animator', fn: 'EclipseAnimatorMCP', use: 'Animation, same job as Moon; keep one.' },
];

function steps(r) {
  return [
    { done: r.rojo, title: 'Install Rojo', text: 'Install Rokit (it manages Rojo), then restart your terminal.', act: [['rokit', 'Get Rokit'], ['rojo', 'Guide']] },
    { done: r.rojoPinned, title: 'Pin Rojo to the project', text: 'In the project folder run: rokit add rojo-rbx/rojo' },
    { done: r.rojoProject, title: 'Project file', text: 'Rojo needs a default.project.json in your game folder. Already have scripts? In Claude Code, in that folder, say: "Create a default.project.json for Rojo that matches this folder." Starting fresh? Open a terminal in a new empty folder and run: rojo init' },
    { done: r.rojoPlugin, title: 'Rojo plugin in Studio', text: 'Run "rojo plugin install", restart Studio, then Plugins > Rojo > Connect while "rojo serve" runs.' },
    { done: r.studioMcp, title: 'Studio MCP', text: 'Update Roblox Studio and open it once.', act: [['mcpdocs', 'Docs']] },
    { done: r.claudeKnows, title: 'Connect Claude to Studio', text: 'In Studio: Assistant > ... > Manage MCP Servers > Enable Studio as MCP server > Quick connect > Claude Code. Or run this in a terminal:', copy: CMD },
  ];
}

const badge = (ok, yes, no) => h('span', { class: 'set-status', 'data-status': ok ? 'good' : 'idle' }, ok ? yes : no);

function setupCard() {
  const repo = h('input', { class: 'rename tr-in', type: 'text', placeholder: 'GitHub project, e.g. tfooio/destroy-the-city', 'aria-label': 'GitHub project', autocomplete: 'off' });
  return h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Get a friend\'s project'),
    h('p', { class: 'dim' }, 'New to GitHub? Paste the project name, press Copy, open Claude Code in an empty folder and paste. Claude does the setup and asks before installing anything.'),
    h('div', { class: 'set-actions' }, repo, h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      const t = repo.value.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
      const ok = await wb().studioCopy('setup:' + t);
      flash(ok ? 'good' : 'error', ok ? 'Copied. Paste it into Claude Code.' : 'Type it like owner/name, for example tfooio/destroy-the-city.');
    } }, 'Copy setup prompt')));
}

function detail(project) {
  const i = project.index ?? 0;
  if (!res || forIndex !== i) { load(i, refresh); return h('p', { class: 'set-status', 'data-status': 'checking' }, 'Checking your setup'); }
  const list = steps(res); const ready = list.filter((s) => s.done).length;
  const plug = (p) => h('div', { class: 'tk-row' }, h('div', { class: 'tk-main' }, h('div', { class: 'tk-name' }, p.name)), h('div', { class: 'tk-act' }, badge(res.plugins[p.key], 'Installed', 'Not found')));
  return h('div', {},
    h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, `Rojo and Studio connection \u00b7 ${project.name || 'project'}`),
      h('p', { class: 'set-status', 'data-status': ready === list.length ? 'good' : 'idle' }, `${ready} of ${list.length} ready`),
      ...list.map((s, n) => h('div', { class: 'tk-row' }, h('div', { class: 'tk-main' }, h('div', { class: 'tk-name' }, `${n + 1}. ${s.title}`),
        !s.done && h('div', { class: 'dim' }, s.text), !s.done && s.copy && h('code', { class: 'dim' }, s.copy)),
        h('div', { class: 'tk-act' }, badge(s.done, 'Ready', 'To do'),
          ...(!s.done ? (s.act || []) : []).map(([w, label]) => h('button', { class: 'btn', type: 'button', onclick: () => wb().studioOpen(w) }, label)),
          !s.done && s.copy && h('button', { class: 'btn', type: 'button', onclick: async () => { copied = (await wb().studioCopy('studio-mcp')) ? 'Copied' : 'Copy failed'; flash(copied === 'Copied' ? 'good' : 'error', copied === 'Copied' ? 'Command copied. Paste it into a terminal.' : 'Could not copy. Select the command and copy it by hand.'); refresh(); } }, copied || 'Copy')))),
      h('div', { class: 'set-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => { res = null; refresh(); } }, 'Check again'))),
    setupCard(),
    h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Studio plugins'),
      ...PLUGINS.map(plug),
      h('div', { class: 'set-actions' }, h('button', { class: 'btn', type: 'button', onclick: async () => {
        if (!(await confirmDialog({ title: 'Add plugin files to Studio?', yes: 'Choose files', body: [h('p', {}, 'Kiln copies the .rbxm or .rbxmx files you pick into your Studio plugins folder, and never overwrites one you already have. Plugins run code inside Studio, so only add files from someone you trust.')] }))) return;
        const r = await wb().studioImport();
        importMsg = !r.ok ? { ok: false, text: r.error } : { ok: Boolean(r.copied.length), text: `${r.copied.length ? `Added ${r.copied.join(', ')}. Restart Studio.` : 'Nothing added.'}${r.skipped.length ? ` Skipped: ${r.skipped.map((x) => `${x.name} (${x.why})`).join(', ')}.` : ''}` };
        res = null; refresh(); } }, 'Add plugin files...'),
        h('button', { class: 'btn', type: 'button', onclick: () => wb().studioOpen('plugins') }, 'Open folder'),
        importMsg && h('span', { class: 'set-status', 'data-status': importMsg.ok ? 'good' : 'idle' }, importMsg.text)),
      h('details', { class: 'fold' }, h('summary', {}, 'What are these?'),
        ...PLUGINS.map((p) => h('p', { class: 'dim' }, `${p.name}: ${p.use}`)),
        h('p', { class: 'dim' }, 'Claude uses them in Edit mode only. Publishing or spending Robux needs your approval. Third-party code: Kiln never downloads or bundles it.'))));
}

function summary() {
  if (!res) { load(0, refresh); return [{ key: 'studio', label: 'Studio setup', home: false, num: null, fmt: () => '...', series: [], note: 'Checking...', help: 'Checks your Rojo and Roblox Studio connection.' }]; }
  const list = steps(res); const n = list.filter((s) => s.done).length;
  return [{ key: 'studio', label: 'Studio setup', home: false, num: n, fmt: (v) => `${v} of ${list.length} ready`, series: [], note: n === list.length ? 'Rojo and Studio MCP are connected' : 'Open for the step-by-step guide', help: 'Guide and live check for Rojo, the built-in Studio MCP and the Studio plugins Claude can use.' }];
}

export default { id: 'studio', nav: 'Studio', tag: 'setup', icon: 'agents', title: 'Roblox · Studio setup', blurb: 'Connect Claude to Roblox Studio: Rojo, the built-in Studio MCP and your Studio plugins, with a live checklist.', empty: '', source: 'studio', file: '', summary, detail };
