// The list of project folders, kept in the app's user-data folder.
const fs = require('node:fs');
const path = require('node:path');

function createStore(file) {
  const read = () => {
    try {
      const list = JSON.parse(fs.readFileSync(file, 'utf8')).projects;
      return Array.isArray(list) ? list.filter((p) => typeof p === 'string') : [];
    } catch {
      return [];
    }
  };
  const write = (projects) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ projects }, null, 2));
    return projects;
  };
  return {
    list: read,
    add(dir) {
      const p = path.resolve(dir);
      const list = read();
      return list.includes(p) ? list : write([...list, p]);
    },
    remove(index) {
      const list = read();
      return Number.isInteger(index) && index >= 0 && index < list.length ? write(list.filter((_, i) => i !== index)) : list;
    },
  };
}

module.exports = { createStore };
