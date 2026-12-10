import { h } from '../lib/dom.js';
import { flash } from '../lib/toast.js';
import { confirmDialog } from '../lib/dialog.js';
import { fmtInt } from '../lib/format.js';

let status = null; let data = null; let loading = false; let busy = false; let msg = ''; let err = '';
const refresh = () => window.dispatchEvent(new Event('kiln:refresh'));
const wb = () => window.workbench;
const draft = { template: '', owner: 'group', publish: false, name: '' };

async function load(done) {
  if (loading) return; loading = true;
  try { status = await wb().robloxStatus(); data = status.hasKey && status.groupId ? await wb().robloxOverview() : null; } finally { loading = false; }
  done();
}
const reload = () => { status = null; data = null; refresh(); };
async function act(fn, ok = '') { busy = true; msg = ''; err = ''; flash('idle', 'Working...'); refresh(); let r; try { r = await fn(); } catch { r = { ok: false, error: 'Something went wrong. Try again.' }; } busy = false; if (r.ok) { msg = ok; flash('good', ok || 'Done.'); } else { err = r.error || 'That did not work.'; flash('error', err); } reload(); return r; }

function summary(project) {
  const on = Boolean(project.rbx?.connected);
  return [{ key: 'group', label: 'Roblox group', home: false, num: on ? 1 : 0, fmt: () => (on ? 'Connected' : 'Not connected'), series: [],
    note: on ? (data?.ok ? `${data.group.name} · ${fmtInt(data.group.members ?? 0)} members` : 'Open to manage roles and requests') : 'Connect to manage roles and requests from Kiln',
    help: 'Manage your Roblox group with your own API key, which Kiln stores encrypted on this PC. Roblox does not let apps change role permissions or revenue splits, so Kiln guides you through those.' }];
}

const steps = (...items) => h('ol', { class: 'dim grp-steps' }, items.map((t) => h('li', {}, t)));
const open = (which, label) => h('button', { class: 'btn', type: 'button', onclick: async () => { if (!(await wb().robloxOpen(which))) { err = 'Enter your group id first.'; refresh(); } } }, label);

// Feedback is written straight into this element, so it shows even if the page does not repaint. Saving also checks the key with Roblox.
async function save(key, gid, note) {
  const say = (tone, text) => { note.hidden = false; note.dataset.status = tone; note.textContent = text; };
  say('idle', 'Saving...');
  try {
    if (key.value) { const r = await wb().robloxSetKey(key.value); if (!r.ok) return say('error', r.error || 'Could not save the key.'); }
    const g = await wb().robloxSetGroup(gid.value); if (!g.ok) return say('error', g.error || 'Could not save the group id.');
    say('idle', 'Saved. Checking with Roblox...');
    const o = await wb().robloxOverview();
    if (o.ok) { say('good', `Saved and connected: ${o.group.name}`); msg = `Connected to ${o.group.name}.`; err = ''; } else say('error', `Saved, but Roblox said: ${o.error}`);
    status = null; data = null; setTimeout(refresh, 1500);
  } catch { say('error', 'Something went wrong. Nothing was confirmed; try again.'); }
}

function connect() {
  const note = h('span', { class: 'set-status', 'data-status': 'idle', hidden: true });
  const key = h('input', { class: 'rename tr-in', type: 'password', placeholder: 'Paste your API key', autocomplete: 'off', 'aria-label': 'Roblox API key' });
  const gid = h('input', { class: 'rename num-in', type: 'number', min: '1', placeholder: 'Group id', value: status?.groupId || '', 'aria-label': 'Group id' });
  return h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, status?.hasKey ? 'Connected' : 'Connect your Roblox account'),
    !status?.available && h('p', { class: 'set-status', 'data-status': 'error' }, 'This PC cannot encrypt the key, so Kiln will not store it.'),
    !status?.hasKey && steps('Open the Roblox credentials page and create an API key (Open Cloud) under your own user account, not the group. Roblox recommends that, and Kiln then acts as you with your group rank. Name it something like "Kiln".',
      'Under Access Permissions, open "Select API System", type "groups" and pick the one named exactly groups (not legacy-groups or group-forums). Tick its operations for reading roles, members and join requests, and for changing roles and answering join requests. Add your group under restrictions if the form asks.',
      'To let Kiln create and name experiences, add the universe systems too (type "universe"): the experiences one with write access, and the places one with write access (needed for the name). Skip this if you only want to manage the group.',
      'Copy the key once, paste it below, and enter your group id: open your group page and copy the number in the address, roblox.com/communities/<number>/name (usually 6 to 9 digits).'),
    h('div', { class: 'set-actions' }, open('credentials', 'Open credentials page'), open('group', 'Open my group page')),
    h('div', { class: 'set-actions' }, key, gid),
    h('div', { class: 'set-actions' }, h('button', { class: 'btn primary', type: 'button', disabled: busy, onclick: () => save(key, gid, note) }, 'Save'),
      status?.hasKey && h('button', { class: 'btn', type: 'button', onclick: () => act(() => wb().robloxClearKey(), 'Key removed.') }, 'Remove key'),
      note, msg && h('span', { class: 'set-status', 'data-status': 'good' }, msg), err && h('span', { class: 'set-status', 'data-status': 'error' }, err)),
    h('p', { class: 'dim' }, 'The key is encrypted with your Windows account, kept only on this PC, and never shown again. Kiln never asks for your Roblox password or login cookie.'));
}

function roleSelect(roles, current) { return h('select', { class: 'btn', 'aria-label': 'Role' }, roles.map((r) => h('option', { value: r.id, selected: r.id === current }, r.name))); }

function members(d) {
  if (d.membersError) return h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Members'), h('p', { class: 'set-status', 'data-status': 'error' }, d.membersError));
  const roleName = (id) => d.roles.find((r) => r.id === id)?.name || 'Unknown role';
  return h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, `Members${d.moreMembers ? ' (first 100)' : ''}`),
    ...d.members.map((m) => { const sel = roleSelect(d.roles, m.roleId);
      return h('div', { class: 'tk-row' }, h('div', { class: 'tk-main' }, h('div', { class: 'tk-name' }, m.name), h('div', { class: 'dim' }, roleName(m.roleId))),
        h('div', { class: 'tk-act' }, sel, h('button', { class: 'btn', type: 'button', disabled: busy, onclick: async () => {
          const to = Number(sel.value); if (to === m.roleId) return;
          if (await confirmDialog({ title: `Change ${m.name}'s role?`, yes: 'Change role', body: [h('p', {}, `${m.name} will go from ${roleName(m.roleId)} to ${roleName(to)} in ${d.group.name}. Their permissions change immediately.`)] })) act(() => wb().robloxAssign(m.membership, to, true), `${m.name} is now ${roleName(to)}.`);
        } }, 'Set role')));
    }));
}

function requests(d) {
  return h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Join requests'),
    d.requestsError ? h('p', { class: 'set-status', 'data-status': 'error' }, d.requestsError) : !d.requests.length ? h('p', { class: 'dim' }, 'None waiting.') : d.requests.map((r) => h('div', { class: 'tk-row' },
      h('div', { class: 'tk-main' }, h('div', { class: 'tk-name' }, r.name)),
      h('div', { class: 'tk-act' }, h('button', { class: 'btn primary', type: 'button', disabled: busy, onclick: async () => { if (await confirmDialog({ title: `Accept ${r.name}?`, yes: 'Accept', body: [h('p', {}, `${r.name} will join ${d.group.name} with the lowest role.`)] })) act(() => wb().robloxAnswer(r.id, true), `${r.name} accepted.`); } }, 'Accept'),
        h('button', { class: 'btn', type: 'button', disabled: busy, onclick: () => act(() => wb().robloxAnswer(r.id, false), `${r.name} declined.`) }, 'Decline')))));
}

function create(d) {
  const t = h('input', { class: 'rename num-in', type: 'number', min: '1', placeholder: 'Template place id', value: draft.template, 'aria-label': 'Template place id', oninput: (e) => { draft.template = e.target.value; } });
  const nm = h('input', { class: 'rename tr-in', type: 'text', maxlength: '50', placeholder: 'Experience name', value: draft.name, 'aria-label': 'Experience name', oninput: (e) => { draft.name = e.target.value; } });
  const owner = h('select', { class: 'btn', 'aria-label': 'Owner', onchange: (e) => { draft.owner = e.target.value; } }, h('option', { value: 'group', selected: draft.owner === 'group' }, `Owned by ${d.group.name}`), h('option', { value: 'me', selected: draft.owner === 'me' }, 'Owned by me'));
  const pub = h('label', { class: 'dim' }, h('input', { type: 'checkbox', checked: draft.publish, onchange: (e) => { draft.publish = e.target.checked; } }), ' Publish right away');
  return h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Create a new experience'),
    h('p', { class: 'dim' }, 'Copies a template place into a new experience. Template place 95206881 is the official Roblox Baseplate, or use any place you own. Group-owned experiences are managed with the group roles; for an experience owned by one person, add the others as Team Create collaborators in Studio (see the guide below).'),
    h('div', { class: 'set-actions' }, nm), h('div', { class: 'set-actions' }, t, owner, pub, h('button', { class: 'btn primary', type: 'button', disabled: busy, onclick: async () => {
      const who = draft.owner === 'group' ? d.group.name : 'your own account';
      if (!(await confirmDialog({ title: 'Create a new experience?', yes: 'Create', body: [h('p', {}, `A new experience${draft.name.trim() ? ` called "${draft.name.trim()}"` : ''} will be created from place ${draft.template || '?'}, owned by ${who}${draft.publish ? ' and published' : ' (not published)'}.`)] }))) return;
      const r = await act(() => wb().robloxCreate({ template: Number(draft.template), owner: draft.owner, publish: draft.publish, name: draft.name }));
      if (r.ok) { msg = `Created${draft.name.trim() && !r.renameError ? ` "${draft.name.trim()}"` : ''}. Universe ${r.universeId}, place ${r.rootPlaceId}.`; if (r.renameError) { err = `Created, but it could not be renamed: ${r.renameError} Rename it in Creator Hub.`; flash('idle', err); } refresh(); }
    } }, 'Create')),
    msg && h('p', { class: 'set-status', 'data-status': 'good' }, msg), err && h('p', { class: 'set-status', 'data-status': 'error' }, err));
}

function guide() {
  const card = (title, intro, list, links) => h('div', { class: 'grp-guide' }, h('strong', {}, title), h('p', { class: 'dim' }, intro), steps(...list), links && h('div', { class: 'set-actions' }, links));
  return h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Guides for what Roblox only allows on its own pages'),
    h('p', { class: 'dim' }, 'Roblox does not let apps change role permissions, create or delete ranks, split revenue or manage Team Create collaborators. These guides tell you exactly where to click. Menu names can change a little over time.'),
    card('Change what a role can do', 'For example, let moderators manage members but not group funds.', ['Open your group configuration page.', 'Go to Roles, pick the role, and tick or untick its permissions.', 'Save, then check with a member of that role that they can do what you expect.'], open('configure', 'Open group settings')),
    card('Split profits between people', 'Roblox pays group earnings to the group. Splitting is done with group payouts, by someone with permission to spend group funds.', ['Open your group configuration page and choose Revenue, then Payouts.', 'Choose recurring payouts to set a percentage per member, or a one-time payout for a fixed amount.', 'If Payouts is missing, the group may not meet Roblox\'s requirements yet; the page says why.', 'Agree the split in writing with everyone first. Payouts are hard to undo.'], open('configure', 'Open group settings')),
    card('Work together on one game', 'Group-owned: everyone with the right group role can open it in Studio. Owned by one person: add the others as collaborators.', ['In Studio, open the place and go to Home, then Team Create, and turn it on.', 'Choose Collaborators and add the people who should edit (only the two of you, if you want).', 'Each person opens it from the Team Create list in Studio.'], open('teamcreate', 'Open Roblox guide')));
}

function detail() {
  const root = h('div', {});
  const paint = () => {
    if (!status) { root.replaceChildren(h('p', { class: 'dim' }, 'Loading…')); load(paint); return; }
    const parts = [connect()];
    if (status.hasKey && status.groupId) {
      if (!data) parts.push(h('p', { class: 'dim' }, 'Loading group…'));
      else if (!data.ok) parts.push(h('div', { class: 'panel set' }, h('p', { class: 'set-status', 'data-status': 'error' }, data.error)));
      else parts.push(h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, data.group.name), h('p', { class: 'dim' }, `${fmtInt(data.group.members ?? 0)} members · ${data.roles.length} roles${data.rolesError ? ` · ${data.rolesError}` : ''}`),
        h('div', { class: 'set-actions' }, h('button', { class: 'btn', type: 'button', onclick: reload }, 'Refresh'))), requests(data), members(data), create(data));
    }
    parts.push(guide());
    root.replaceChildren(...parts);
  };
  paint();
  if (status) load(paint);
  return root;
}

export default {
  id: 'group', nav: 'Group', tag: 'roblox', icon: 'agents', title: 'Roblox · Group',
  blurb: 'Manage your Roblox group and start new experiences from Kiln, with guides for what Roblox only allows on its own pages.',
  empty: '', source: 'group', file: '', summary, detail,
};
