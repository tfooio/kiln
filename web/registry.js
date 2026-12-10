// A panel is a plain object. To add one: create web/panels/<id>.js and add it to the list below.
//
//   id       unique string, used in the URL hash
//   nav      sidebar label;  tag  small mono tag beside it;  icon  a name from lib/icons.js
//   title    group heading on the Home view;  blurb  one line under the page title
//   source   'tasks' | 'assets'   which project log feeds it
//   file     log filename, used for empty-state text
//   summary(project) -> Card[]    [] when there is nothing to show
//            Card = { key, label, num (number|null), fmt(num) -> string, series: number[], note, help, home?: false }
//            home:false keeps a card off the Home overview (it still shows on the panel's own page)
//   empty    optional empty-state text (default: about a missing log file)
//   detail(project, card) -> HTMLElement   shown when a card is opened
//
// project = { name, tasks[], assets[], skipped: {tasks, assets}, missing: [filenames] }
import efficiency from './panels/efficiency.js';
import assets from './panels/assets.js';
import agents from './panels/agents.js';
import usage from './panels/usage.js';
import toolkit from './panels/toolkit.js';
import trends from './panels/trends.js';
import lessons from './panels/lessons.js';
import group from './panels/group.js';
import team from './panels/team.js';
import studio from './panels/studio.js';

export const panels = [agents, usage, efficiency, assets, trends, lessons, group, team, studio, toolkit];
