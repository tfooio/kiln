// Writes a specialist's accepted lessons into .claude/agents/<area>.md between markers. Text outside the markers is never touched.
const fs = require('node:fs');
const path = require('node:path');

const START = '<!-- kiln:lessons:start (managed by Kiln; edit lessons in the Lessons tab) -->'; const END = '<!-- kiln:lessons:end -->';
const slug = (area) => String(area).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'area';
const fileFor = (dir, area) => path.join(dir, '.claude', 'agents', `${slug(area)}.md`);

function block(lessons) { return `${START}\n${lessons.length ? lessons.map((l) => `- ${l}`).join('\n') : '- (no accepted lessons yet)'}\n${END}`; }

function render(dir, area, lessons) {
  const f = fileFor(dir, area); fs.mkdirSync(path.dirname(f), { recursive: true });
  let cur = null; try { cur = fs.readFileSync(f, 'utf8'); } catch { /* new file */ }
  let next;
  if (cur === null) {
    next = `---\nname: ${slug(area)}\ndescription: Specialist for the ${area} area of this game. Use for changes limited to ${area}.\n---\nYou work only on the ${area} area. Stay inside it; ask before touching other areas.\n\n## Lessons\n${block(lessons)}\n`;
  } else if (cur.includes(START) && cur.includes(END)) {
    const a = cur.indexOf(START); const b = cur.indexOf(END) + END.length;
    if (b <= a) return { ok: false, error: 'Lesson markers are damaged in ' + path.basename(f) };
    next = cur.slice(0, a) + block(lessons) + cur.slice(b);
  } else next = `${cur.replace(/\s*$/, '')}\n\n## Lessons\n${block(lessons)}\n`;
  if (next !== cur) {
    if (cur !== null && !fs.existsSync(f + '.kiln-backup')) fs.writeFileSync(f + '.kiln-backup', cur);
    const tmp = f + '.tmp'; fs.writeFileSync(tmp, next); fs.renameSync(tmp, f);
  }
  return { ok: true, file: f };
}

module.exports = { render, slug, fileFor, START, END };
