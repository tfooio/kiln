import { h } from '../lib/dom.js';
import { confirmDialog } from '../lib/dialog.js';

const wb = () => window.workbench;
const refresh = () => window.dispatchEvent(new Event('kiln:refresh'));
let importMsg = '';
let res = null; let forIndex = -1; let loading = false; let copied = '';

async function load(index, done) {
  if (loading) return; loading = true;
  try { res = await wb().studioCheck(index); forIndex = index; } finally { loading = false; }
  done();
}
const CMD = 'claude mcp add Roblox_Studio -- cmd.exe /c "%LOCALAPPDATA%\\Roblox\\mcp.bat"';
const PLUGINS = [
  { key: 'framewisp', name: 'Framewisp', fn: 'FramewispMCP', use: 'Figma design (6-character code) to Roblox UI, plus layout fixes for imported GUI.' },
  { key: 'vfx', name: 'VFX Studio', fn: 'VFXStudioMCP', use: 'Particle effects: bursts, glows, impacts, with textures, curves and preview.' },
  { key: 'moon', name: 'Moon Animator 2', fn: 'MoonAnimatorMCP', use: 'Character animation with pose keys, exported as a KeyframeSequence.' },
  { key: 'eclipse', name: 'Eclipse Animator', fn: 'EclipseAnimatorMCP', use: 'Same job as Moon Animator; keep whichever you prefer.' },
];

function steps(r) {
  return [
    { done: r.rojo, title: 'Install Rojo', text: 'Rojo syncs your Luau files into Studio. Easiest route: install Rokit (it manages Rojo versions), then run "rokit add rojo-rbx/rojo" in your project folder. Restart the terminal afterwards.', act: [['rokit', 'Get Rokit'], ['rojo', 'Rojo install guide']] },
    { done: r.rojoPinned, title: 'Pin Rojo to this project', text: 'A rokit.toml (or aftman.toml) listing rojo in the project folder makes everyone use the same version. "rokit add rojo-rbx/rojo" creates it.' },
    { done: r.rojoProject, title: 'Project file', text: 'The project needs a default.project.json. In a new folder run "rojo init"; in an existing one, ask Claude to create it from your folder layout.' },
    { done: r.rojoPlugin, title: 'Rojo plugin in Studio', text: 'Run "rojo plugin install" once. It places the plugin in your Studio plugins folder. Restart Studio, then use Plugins > Rojo > Connect while "rojo serve" runs.' },
    { done: r.studioMcp, title: 'Studio MCP (built into Studio)', text: 'Update Roblox Studio to the latest version and open it once. That creates the Studio MCP launcher this check looks for.', act: [['mcpdocs', 'Roblox MCP docs']] },
    { done: r.claudeKnows, title: 'Connect Claude to Studio', text: 'Easiest: in Studio open Assistant, "...", Manage MCP Servers, turn on "Enable Studio as MCP server", then Quick connect > Claude Code. Or paste the command below into a terminal, then restart Claude Code.', copy: CMD },
  ];
}

function detail(project) {
  const i = project.index ?? 0;
  if (!res || forIndex !== i) { load(i, refresh); return h('p', { class: 'dim' }, 'Checking your setup...'); }
  const list = steps(res); const ready = list.filter((s) => s.done).length;
  const plug = (p) => h('div', { class: 'tk-row' }, h('div', { class: 'tk-main' }, h('div', { class: 'tk-name' }, p.name), h('div', { class: 'dim' }, `${p.use} Claude calls it through CoreGui.${p.fn}.`)),
    h('div', { class: 'tk-act' }, h('span', { class: res.plugins[p.key] ? 'dim' : 'set-status', 'data-status': res.plugins[p.key] ? '' : 'error' }, res.plugins[p.key] ? 'Installed' : 'Not found')));
  return h('div', {},
    h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, `Rojo and Studio connection: ${ready} of ${list.length} ready`),
      ...list.map((s, n) => h('div', { class: 'tk-row' }, h('div', { class: 'tk-main' }, h('div', { class: 'tk-name' }, `${n + 1}. ${s.title}`), h('div', { class: 'dim' }, s.text),
        s.copy && h('code', { class: 'dim' }, s.copy)),
        h('div', { class: 'tk-act' }, h('span', { class: s.done ? 'dim' : 'set-status', 'data-status': s.done ? '' : 'error' }, s.done ? 'Ready' : 'To do'),
          ...(s.act || []).map(([w, label]) => h('button', { class: 'btn', type: 'button', onclick: () => wb().studioOpen(w) }, label)),
          s.copy && h('button', { class: 'btn', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(s.copy); copied = 'Copied.'; } catch { copied = 'Copy failed; select the text instead.'; } refresh(); } }, copied || 'Copy command')))),
      h('div', { class: 'set-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => { res = null; refresh(); } }, 'Check again'))),
    h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Studio plugins for Claude'),
      h('p', { class: 'dim' }, 'These Studio plugins let Claude drive tools inside Studio (Edit mode) through the Studio MCP. Kiln only detects them in your plugins folder; it never downloads or bundles them. Install each from its creator, using the MCP-enabled build, and treat them as third-party code you have not audited.'),
      ...PLUGINS.map(plug),
      h('div', { class: 'set-actions' }, h('button', { class: 'btn', type: 'button', onclick: async () => {
        if (!(await confirmDialog({ title: 'Add plugin files to Studio?', yes: 'Choose files', body: [h('p', {}, 'You pick .rbxm or .rbxmx files, and Kiln copies them into your Studio plugins folder. Plugins run code inside Studio, so only add files from someone you trust. Kiln never overwrites a plugin you already have.')] }))) return;
        const r = await wb().studioImport(); importMsg = !r.ok ? r.error : `${r.copied.length ? `Added ${r.copied.join(', ')}. Restart Studio to load ${r.copied.length > 1 ? 'them' : 'it'}.` : 'Nothing added.'}${r.skipped.length ? ` Skipped: ${r.skipped.map((x) => `${x.name} (${x.why})`).join(', ')}.` : ''}`;
        res = null; refresh(); } }, 'Add plugin files...'),
        h('button', { class: 'btn', type: 'button', onclick: () => wb().studioOpen('plugins') }, 'Open plugins folder'), importMsg && h('span', { class: 'dim' }, importMsg)),
      h('p', { class: 'dim' }, 'Ground rules that keep this safe: Claude works in Edit mode only, and anything that publishes an animation or asset, or spends Robux, needs your approval. Effects and animations made inside Studio are not in your Rojo files until exported or recreated in code. Tell Claude to ask each plugin for "help" first; it lists what that plugin can do.')));
}

function summary() {
  if (!res) { load(0, refresh); return [{ key: 'studio', label: 'Studio setup', home: false, num: null, fmt: () => '...', series: [], note: 'Checking...', help: 'Checks your Rojo and Roblox Studio connection.' }]; }
  const list = steps(res); const n = list.filter((s) => s.done).length;
  return [{ key: 'studio', label: 'Studio setup', home: false, num: n, fmt: (v) => `${v} of ${list.length} ready`, series: [], note: n === list.length ? 'Rojo and Studio MCP are connected' : 'Open for the step-by-step guide', help: 'Guide and live check for Rojo, the built-in Studio MCP and the Studio plugins Claude can use.' }];
}

export default { id: 'studio', nav: 'Studio', tag: 'setup', icon: 'agents', title: 'Roblox · Studio setup', blurb: 'Connect Claude to Roblox Studio: Rojo, the built-in Studio MCP and your Studio plugins, with a live checklist.', empty: '', source: 'studio', file: '', summary, detail };
