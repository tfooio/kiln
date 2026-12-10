import { panels } from './registry.js';
import { h } from './lib/dom.js';
import { enter, leave } from './lib/spring.js';
import { createMetric } from './lib/card.js';
import { icon } from './lib/icons.js';
import { plural } from './lib/format.js';

const POLL_MS = 5000;
const state = { projects: [], index: 0, last: '', list: '', update: { status: 'idle' }, version: '', dismissed: '' };
let current = null; // { el, kind: 'list' | 'detail', update(project) -> bool }

// ---- shell ----------------------------------------------------------------
const links = new Map();
function navLink(id, href, label, iconName, tag) {
  const a = h('a', { href }, icon(iconName), h('span', { class: 'nav-label' }, label), tag && h('span', { class: 'nav-tag' }, tag));
  links.set(id, a);
  return a;
}
const nav = h('nav', { class: 'nav', 'aria-label': 'Panels' },
  navLink('home', '#/', 'Home', 'home'),
  panels.map((p) => navLink(p.id, `#/${p.id}`, p.nav, p.icon, p.tag)));
const settingsLink = navLink('settings', '#/settings', 'Settings', 'gear');
const projectSlot = h('div', { class: 'project' });
const banner = h('div', { class: 'banner', hidden: true, role: 'status' });
const stats = h('div', { class: 'stats' });
const status = h('span', { class: 'status' });
const stage = h('main', { class: 'stage' });

document.getElementById('app').append(
  h('aside', { class: 'side' },
    h('div', { class: 'brand' }, icon('mark'), h('span', { class: 'brand-name' }, 'Kiln')),
    nav,
    settingsLink,
    h('div', { class: 'side-foot' }, h('span', { class: 'foot-label' }, 'Project'), projectSlot)),
  h('div', { class: 'main' }, h('header', { class: 'strip' }, stats, status), stage, banner),
);

const setActive = (id) => links.forEach((a, k) => (k === id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
const stat = (key, value, warn) => h('span', { class: 'stat' + (warn ? ' warn' : '') }, key, h('b', {}, value));

function paintStats() {
  const pr = state.projects[state.index];
  if (!pr) return stats.replaceChildren();
  const skipped = (pr.skipped.tasks || 0) + (pr.skipped.assets || 0);
  stats.replaceChildren(...[stat('Tasks', pr.tasks.length), stat('Experiments', pr.assets.length), skipped > 0 && stat('Skipped lines', skipped, true)].filter(Boolean));
}

function paintProjects() {
  const names = state.projects.map((p) => p.name);
  if (names.length < 2) return projectSlot.replaceChildren(h('span', { class: 'project-name' }, names[0] || 'No project yet'));
  projectSlot.replaceChildren(h('select', { 'aria-label': 'Project', onchange: (e) => { state.index = e.target.selectedIndex; paintStats(); route(); } },
    names.map((n, i) => h('option', { value: i, selected: i === state.index }, n))));
}

// ---- views ----------------------------------------------------------------
const signature = (project, list) =>
  JSON.stringify(list.map((p) => [p.id, p.summary(project).map((c) => c.key), project.skipped[p.source] || 0, project.missing.includes(p.file)]));

const emptyText = (p, project) =>
  project.missing.includes(p.file) ? `No logs/${p.file} found in this project.` : `logs/${p.file} has no usable rows yet.`;

const pageHead = (title, sub) => h('header', { class: 'page-head' }, h('h1', {}, title), sub && h('p', { class: 'sub' }, sub));

// Home shows every panel's cards; a panel page shows one panel's cards plus its detail.
function buildList(project, list, head) {
  const metrics = new Map();
  const solo = list.length === 1;
  const slot = solo ? h('div', { class: 'detail-slot' }) : null;
  const paintSlot = (pr) => {
    if (!solo) return;
    const cards = list[0].summary(pr);
    slot.replaceChildren(cards.length ? list[0].detail(pr, cards[0]) : '');
  };
  const root = h('section', { class: 'view' }, head);
  for (const p of list) {
    const group = h('div', { class: 'group' }, !solo && h('h2', { class: 'group-title' }, p.title));
    const cards = p.summary(project);
    if (cards.length) {
      group.append(h('div', { class: 'grid' }, cards.map((c) => {
        const m = createMetric(c, { onclick: () => { location.hash = `#/${p.id}/${c.key}`; } });
        metrics.set(`${p.id}/${c.key}`, m);
        return m.el;
      })));
    } else {
      group.append(h('div', { class: 'empty' }, emptyText(p, project)));
    }
    const skipped = project.skipped[p.source] || 0;
    if (skipped) group.append(h('p', { class: 'foot' }, `${plural(skipped, 'malformed line')} skipped in ${p.file}`));
    root.append(group);
  }
  paintSlot(project);
  if (slot) root.append(slot);
  const sig = signature(project, list);
  return {
    kind: 'list',
    el: root,
    update(next) {
      if (signature(next, list) !== sig) return false;
      for (const p of list) for (const c of p.summary(next)) metrics.get(`${p.id}/${c.key}`).update(c);
      paintSlot(next);
      return true;
    },
  };
}



function buildOnboarding() {
  return {
    kind: 'list',
    el: h('section', { class: 'view' },
      pageHead('Welcome', 'Point Kiln at a game project folder. It reads logs/tasks.jsonl and logs/asset-experiments.jsonl.'),
      h('div', { class: 'empty' }, h('p', {}, 'No project folders yet.'), h('button', { class: 'btn primary', type: 'button', onclick: addProject }, 'Add project folder'))),
    update: (next) => !next,
  };
}

const updateLine = (u) => ({
  idle: 'Not checked yet.',
  checking: 'Checking for updates\u2026',
  uptodate: `You are on the latest version (v${state.version}).`,
  downloading: `Downloading version ${u.version} \u2014 ${u.percent ?? 0}%`,
  ready: `Version ${u.version} is ready to install.`,
  error: `Could not check for updates: ${u.message || 'unknown error'}`,
}[u.status] || '');

function buildSettings() {
  const projectsBox = h('div', { class: 'panel set' });
  const updatesBox = h('div', { class: 'panel set' });
  const aboutBox = h('div', { class: 'panel set' });
  const paint = () => {
    projectsBox.replaceChildren(...[
      h('h3', { class: 'set-title' }, 'Projects'),
      ...state.projects.map((p, i) => h('div', { class: 'set-row' },
        h('div', { class: 'set-main' }, h('div', {}, p.name), h('div', { class: 'mono dim' }, p.path)),
        h('button', { class: 'btn', type: 'button', onclick: () => removeProject(i) }, 'Remove'))),
      !state.projects.length && h('p', { class: 'dim' }, 'No project folders yet.'),
      h('div', { class: 'set-actions' }, h('button', { class: 'btn primary', type: 'button', onclick: addProject }, 'Add project folder'))].filter(Boolean));
    const u = state.update;
    const busy = u.status === 'checking' || u.status === 'downloading';
    updatesBox.replaceChildren(
      h('h3', { class: 'set-title' }, 'Updates'),
      h('p', { class: 'set-status', 'data-status': u.status }, updateLine(u)),
      h('div', { class: 'set-actions' },
        h('button', { class: 'btn', type: 'button', disabled: busy, onclick: () => window.workbench.checkUpdates() }, 'Check for updates'),
        u.status === 'ready' && h('button', { class: 'btn primary', type: 'button', onclick: () => window.workbench.installUpdate() }, 'Restart and update')));
    aboutBox.replaceChildren(h('h3', { class: 'set-title' }, 'About'), h('p', { class: 'dim' }, `Kiln v${state.version} \u00b7 MIT license`));
  };
  paint();
  return {
    kind: 'list',
    el: h('section', { class: 'view settings' }, pageHead('Settings', 'Projects, updates and about.'), projectsBox, updatesBox, aboutBox),
    update: () => (paint(), true),
  };
}

async function addProject() { await window.workbench.addProject(); poll(); }
async function removeProject(i) { await window.workbench.removeProject(i); poll(); }

function paintBanner() {
  const u = state.update;
  const show = (u.status === 'downloading' || u.status === 'ready') && state.dismissed !== u.version;
  banner.hidden = !show;
  if (!show) return;
  banner.replaceChildren(...(u.status === 'ready' ? [
    h('span', {}, `Version ${u.version} is ready`),
    h('button', { class: 'btn primary', type: 'button', onclick: () => window.workbench.installUpdate() }, 'Restart and update'),
    h('button', { class: 'btn', type: 'button', onclick: () => { state.dismissed = u.version; paintBanner(); } }, 'Later'),
  ] : [h('span', {}, `Downloading version ${u.version} \u2014 ${u.percent ?? 0}%`)]));
}

function goBack() { location.hash = state.list; }

function buildDetail(project, panel, spec) {
  const metric = createMetric(spec, { large: true });
  const body = h('div', {}, panel.detail(project, spec));
  const parent = panels.find((p) => `#/${p.id}` === state.list)?.nav ?? 'Home';
  return {
    kind: 'detail',
    el: h('section', { class: 'view' },
      h('button', { class: 'back', type: 'button', onclick: goBack }, `‹ ${parent}`),
      pageHead(spec.label, panel.title),
      metric.el,
      spec.help && h('p', { class: 'help' }, spec.help),
      body),
    update(next) {
      const s = panel.summary(next).find((c) => c.key === spec.key);
      if (!s) return false;
      metric.update(s);
      body.replaceChildren(panel.detail(next, s));
      return true;
    },
  };
}

function show(next, dir) {
  const prev = current;
  current = next;
  stage.querySelector('.fatal')?.remove();
  stage.scrollTop = 0;
  stage.append(next.el);
  if (prev) {
    prev.el.classList.add('leaving');
    leave(prev.el, { dx: dir * 28 }).finished.then(() => prev.el.remove());
  }
  enter(next.el, { dx: dir * 36 });
}

function route() {
  const project = state.projects[state.index];
  const [, pid, key] = location.hash.split('/');
  if (pid === 'settings' || !project) {
    setActive(pid === 'settings' ? 'settings' : 'home');
    state.list = pid === 'settings' ? state.list : '';
    return show(pid === 'settings' ? buildSettings() : buildOnboarding(), current?.kind === 'detail' ? -1 : 0);
  }
  const panel = panels.find((p) => p.id === pid);
  const spec = panel && key && panel.summary(project).find((c) => c.key === key);
  let view;
  if (spec) {
    if (state.list && state.list !== `#/${panel.id}`) state.list = `#/${panel.id}`; // back goes to Home or this card's own panel
    view = buildDetail(project, panel, spec);
  } else {
    state.list = panel ? `#/${panel.id}` : '';
    view = panel
      ? buildList(project, [panel], pageHead(panel.nav, panel.blurb))
      : buildList(project, panels, pageHead('Home', `What the logs say about ${project.name}.`));
  }
  setActive(panel ? panel.id : 'home');
  const wasDetail = current?.kind === 'detail';
  show(view, view.kind === 'detail' ? (wasDetail ? 0 : 1) : (wasDetail ? -1 : 0));
}

// ---- data -----------------------------------------------------------------
function onData(prevNames) {
  state.index = Math.max(0, Math.min(state.index, state.projects.length - 1));
  if (state.projects.map((p) => p.name).join('\n') !== prevNames) paintProjects();
  paintStats();
  if (!current || current.update(state.projects[state.index]) === false) route();
}

function paintStatus(ok, at) {
  status.className = 'status' + (ok ? '' : ' off');
  status.textContent = ok ? `Live · ${at.toLocaleTimeString()}` : 'Offline · retrying';
}

async function poll() {
  if (document.hidden) return;
  try {
    const text = JSON.stringify(await window.workbench.getData());
    if (text !== state.last) {
      const prevNames = state.projects.map((p) => p.name).join('\n');
      state.last = text;
      state.projects = JSON.parse(text).projects;
      onData(prevNames);
    }
    paintStatus(true, new Date());
  } catch {
    paintStatus(false);
    if (!current && !stage.querySelector('.fatal')) stage.append(h('p', { class: 'empty fatal' }, 'Could not read project data.'));
  }
}

paintProjects();
window.workbench.version().then((v) => { state.version = v; });
window.workbench.updateState().then((u) => { state.update = u; paintBanner(); });
window.workbench.onUpdate((u) => { state.update = u; paintBanner(); current?.update?.(state.projects[state.index]); });
addEventListener('hashchange', route);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && current?.kind === 'detail') goBack(); });
document.addEventListener('visibilitychange', poll);
setInterval(poll, POLL_MS);
poll();
