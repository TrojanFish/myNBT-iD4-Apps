// SPDX-License-Identifier: GPL-3.0-only
// collect and scrub the phone package's diagnostic archive
const { writeFile } = require('node:fs/promises');
const { join } = require('node:path');
const { RT, PLUGIN, SLOT_FILE, SLOT_INFO, quote } = require('./paths');
const { listing } = require('./files');
const { scrub } = require('./privacy');
const { sessionsSummary } = require('./sessions');
const { zip } = require('./zip');

const SOURCES = [
  '/fs/ram3/nbt-aa-plugin.log', '/fs/ram3/nbt-aa-boot.log', '/fs/ram3/nbt-aa-state', '/fs/ram3/nbt-cluster.log',
  '/fs/ram3/nbt-aa-native/native.log', '/fs/ram3/nbt-aa-native/native.log.1',
  '/fs/ram3/nbt-aa-native/native.log.head', '/fs/ram3/nbt-a2i-shim.log', '/fs/ram3/nbt-cp-bt-mode',
  '/fs/ram3/nbt-aa-native/decoder.notes', SLOT_INFO, SLOT_FILE, RT + '/slot-a/version',
  RT + '/slot-b/version', RT + '/vid.dpi', '/fs/ram3/nbt-reboot.log',
  RT + '/sessions.log', RT + '/sessions.log.1', RT + '/boot.guard', RT + '/boot.guard.log',
  RT + '/boot.history', RT + '/alive',
];

function privacyReport(changed) {
  const lines = [
    'What was changed in the files of this zip before they were saved (on the PC; the head unit keeps',
    'its files as they are). A filter of shapes: please look through the files before posting them.', '',
  ];
  let places = 0;
  for (const [name, counts] of changed) {
    if (counts === null) {
      lines.push(name + ': not text, saved as it is');
    } else {
      const details = Object.keys(counts).sort().map(key => {
        places += counts[key];
        return key + ' x' + counts[key];
      });
      lines.push(name + ': ' + details.join(', '));
    }
  }
  if (!changed.length) lines.push('nothing');
  return { report: Buffer.from(lines.join('\n') + '\n'), places };
}

async function sources(nbt) {
  const paths = [];
  for (const name of ['logs', 'logs.prev', 'snapshots']) {
    const directory = RT + '/' + name;
    if ((await nbt.read('test -d ' + quote(directory))).code === 0) {
      paths.push(...(await listing(nbt, directory)).map(file => directory + '/' + file));
    }
  }
  paths.push(...SOURCES);
  for (const folder of ['/var/dump', '/var/dump/save']) {
    const names = (await listing(nbt, folder)).filter(name => name.endsWith('.log'));
    paths.push(...names.map(name => folder + '/' + name));
  }
  const freezes = (await listing(nbt, RT)).filter(name => name.startsWith('freeze-')).sort();
  if (freezes.length) {
    const folder = RT + '/' + freezes.at(-1);
    const snaps = (await listing(nbt, folder)).sort();
    for (const snap of snaps.length ? [...new Set([snaps[0], snaps.at(-1)])] : []) {
      const names = await listing(nbt, folder + '/' + snap);
      paths.push(...names.map(name => folder + '/' + snap + '/' + name));
    }
  }
  return paths;
}

async function collectLogs(nbt) {
  const entries = [];
  const changed = [];
  let count = 0;
  let journal = false;
  function add(name, bytes) {
    const { data, counts } = scrub(bytes);
    if (counts === null || Object.keys(counts).length) changed.push([name, counts]);
    entries.push([name, data]);
  }
  for (const path of await sources(nbt)) {
    const { code, stdout } = await nbt.read('cat ' + quote(path));
    if (code !== 0) continue;
    add(path.slice(1), stdout);
    count += 1;
    if (/\/sessions\.log(?:\.1)?$/.test(path)) journal = true;
  }
  const overview = await nbt.read(
    `uname -a; ls -l ${RT} ${RT}/slot-a ${RT}/slot-b ${PLUGIN} /var/dump /var/dump/save; ` +
    'pidin 2>&1 | grep -e native_service -e nbt_ -e NmeCmdLine');
  add('overview.txt', overview.stdout);
  const slog = await nbt.read('sloginfo 2>/dev/null | tail -3000');
  add('slog.txt', slog.stdout);
  if (journal) {
    const { stdout } = await nbt.read(`cat '${RT}/sessions.log.1' '${RT}/sessions.log' 2>/dev/null; true`);
    add('summary.txt', Buffer.from(sessionsSummary(stdout.toString())));
  }
  const { report, places } = privacyReport(changed);
  entries.push(['privacy.txt', report]);
  return { entries, count, places };
}

function archiveName(now) {
  const fields = [now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()];
  const [month, day, hour, minute, second] = fields.map(value => String(value).padStart(2, '0'));
  return `nbt-aa-logs-${now.getFullYear()}${month}${day}-${hour}${minute}${second}.zip`;
}

async function saveLogs(nbt, directory, log = console.log, now = new Date()) {
  const { entries, count, places } = await collectLogs(nbt);
  const target = join(directory, archiveName(now));
  await writeFile(target, zip(entries, now));
  log(`${count} files saved: ${target}`);
  log(`Filtered before saving (addresses, phone name, serial numbers): ${places} places, see ` +
    'privacy.txt in the zip. Please still look through the zip before posting it.');
  return { target };
}

module.exports = { saveLogs };
