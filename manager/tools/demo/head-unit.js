// SPDX-License-Identifier: GPL-3.0-only
// pretend apps, search, adapters and SSH session; nothing here opens a network connection
const fs = require('node:fs/promises');
const { join } = require('node:path');
const { InstallError } = require('#nbt/errors');
const { settings, installed, intoSlot, startFrom, withoutSlot, restarted, stateOf, setState, wait } = require('./state');

const ENET = { name: 'Ethernet (ENET cable)', address: '169.254.10.20', linkLocal: true };
const WIFI = { name: 'Wi-Fi', address: '192.168.1.23', linkLocal: false };
let dropSession = () => {};

function lose() {
  dropSession();
  throw new InstallError('SSH error: Connection lost.');
}

function adapters() {
  return { one: [ENET], two: [ENET, WIFI], none: [WIFI] }[settings.adapters];
}

async function copyFiles(id, count, log, progress) {
  progress('copy', 0);
  for (let file = 1; file <= count; file += 1) {
    await wait(300);
    if (settings.operation === 'lost' && file === 3) {
      setState(id, installed(id, { armed: false }));
      lose();
    }
    if (settings.operation === 'mismatch' && file === 3) {
      throw new InstallError('Read-back mismatch: file 3 of ' + count + ' (demo)');
    }
    log('[demo] copied file ' + file + ' of ' + count);
    progress('copy', file);
  }
}

function demoApp(app) {
  const folder = join(process.cwd(), 'build/payload', app.payloadFolder ?? app.id);
  const count = () => (typeof app.fileCount === 'function' ? app.fileCount(folder) : app.fileCount) || 6;
  return {
    ...app,
    fileCount: count,
    remote: session => session,
    readSlots: undefined,
    readAudioSource: undefined,
    async selectSlot(_nbt, slot, log) {
      await wait(400);
      log('[demo] selected slot ' + slot.toUpperCase());
      return setState(app.id, startFrom(stateOf(app.id), slot));
    },
    async removeSlot(_nbt, slot, log) {
      await wait(600);
      log('[demo] removed slot ' + slot.toUpperCase());
      return setState(app.id, withoutSlot(stateOf(app.id), slot));
    },
    loadPayload: async () => ({ providers: [], files: {} }),
    loadPackage: version => ({ providers: version, files: [] }),
    async status(_nbt, log) {
      await wait(200);
      const state = stateOf(app.id);
      log('[demo] status of ' + app.name + ': ' + JSON.stringify(state));
      if (state.error) throw new InstallError(state.error);
      return state;
    },
    async install(_nbt, version, _files, log, progress, options) {
      progress('framework');
      await wait(600);
      if (settings.operation === 'unsupported') {
        throw new InstallError('Missing framework symbols: _ZN3bmw10PluginApp4initEv');
      }
      await copyFiles(app.id, count(), log, progress);
      progress('guard');
      await wait(500);
      const state = installed(app.id);
      const before = stateOf(app.id);
      return setState(app.id, app.releases ? intoSlot(state, options?.slot ?? 'a', version,
        { running: before.running ?? null, slots: before.slots }) : state);
    },
    async checkUpdate(_nbt, _payload, log) {
      await wait(900);
      log('[demo] compared the files on the head unit with this build');
      return { current: settings.update === 'current' };
    },
    async uninstall(_nbt, log) {
      await wait(800);
      if (settings.operation === 'lost') lose();
      log('[demo] removed ' + app.name);
      return setState(app.id, { installed: false, flags: {} });
    },
    async saveLogs(_nbt, directory, log) {
      const file = join(directory, app.id + '-demo.log');
      await fs.writeFile(file, 'Demo log of ' + app.name + '. No head unit was contacted.\n');
      log('Log saved to ' + file);
      return { file };
    },
  };
}

async function search({ signal, onProgress, log, localAddress }) {
  if (settings.search === 'nolink' || settings.adapters === 'none') {
    throw new InstallError('No ENET link: this PC has no 169.254 address, so the subnet was not searched.');
  }
  log('[demo] searching from ' + (localAddress || ENET.address));
  if (settings.search !== 'none') {
    await wait(900);
    const [host, port] = settings.search === 'found' ? ['169.254.199.99', 22] : ['169.254.12.34', 31];
    return { host, port, localAddress: ENET.address };
  }
  const total = 254 * 254;
  for (let step = 1; step <= 10 && !signal?.aborted; step += 1) {
    await wait(250);
    onProgress?.({ checked: Math.round(total * step / 10), total });
  }
  return null;
}

async function restart(_session, _localAddress, log) {
  log('[demo] restart signal, nothing is sent');
  await wait(1200);
  if (settings.restart === 'refused') throw new InstallError('The head unit refused the reset (7F 11 22).');
  restarted();
  log('The head unit is restarting.');
}

async function connect({ host, port, user }, log, onClose) {
  await wait(700);
  if (settings.connect === 'password') throw new InstallError('Login failed for ' + user + ' (demo).');
  if (settings.connect === 'unreachable') throw new InstallError('No connection to ' + host + ':' + port + ' (demo)');
  log('SSH ' + user + '@' + host + ':' + port + '  demo head unit, nothing is sent');
  const timer = settings.connect === 'drops' ? setTimeout(onClose, 15000) : null;
  dropSession = onClose;
  return { close: () => { clearTimeout(timer); dropSession = () => {}; } };
}

module.exports = { adapters, connect, demoApp, restart, search };
