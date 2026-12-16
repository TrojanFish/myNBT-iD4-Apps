// SPDX-License-Identifier: GPL-3.0-only
// verify F3/F6 audio source reading, writing and safety checks
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { discoverApps } = require('#main/apps');
const { RT, PLUGIN, AUDIO_SOURCE, SLOT_FILE, SLOT_INFO, REQUIRED } = require('#nbt/phone/paths');
const { PhoneRemote } = require('#nbt/phone/remote');
const { refused, readsOnly } = require('#nbt/phone/command-safety');
const { readAudioSource, setAudioSource } = require('#nbt/phone/audio-source');

const phone = discoverApps(resolve(__dirname, '../..')).get('android-auto-and-carplay');

function headUnit(files, changes) {
  const has = path => files[path] !== undefined || Object.keys(files).some(name => name.startsWith(path + '/'));
  const check = part => part.replace(/^test /, '').split(' -o ').some(one => {
    const [, not, path] = /^(! )?-[def] '([^']+)'$/.exec(one);
    return has(path) !== Boolean(not);
  });
  return new PhoneRemote({
    async execute(command, { stdin = Buffer.alloc(0) } = {}) {
      assert.equal(refused(command), null);
      if (!readsOnly(command)) {
        changes.push([command, stdin.toString('utf8')]);
        const write = /^cat > '([^']+)'$/.exec(command);
        if (write) files[write[1]] = stdin.toString('utf8');
        const move = /^chmod \d+ '([^']+)' && mv '\1' '([^']+)'$/.exec(command);
        if (move) { files[move[2]] = files[move[1]]; delete files[move[1]]; }
        const rm = /^rm -f '([^']+)'$/.exec(command);
        if (rm) delete files[rm[1]];
        return { code: 0, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) };
      }
      assert.ok(readsOnly(command), command);
      const path = /^cat '([^']+)'$/.exec(command)?.[1];
      const ok = path ? files[path] !== undefined : command.split(' && ').every(check);
      return { code: ok ? 0 : 1, stdout: Buffer.from(path && ok ? files[path] : ''), stderr: Buffer.alloc(0) };
    },
  });
}

const installed = {
  [PLUGIN + '/libNbtAndroidAuto.so']: 'x',
  [PLUGIN + '/NbtAndroidAuto.manifest']: 'x',
  [SLOT_INFO]: 'running=a\nselected=a\n',
  [SLOT_FILE]: 'a\n',
  [RT + '/slot-a/version']: '2026.12.14\n',
  ...Object.fromEntries(REQUIRED.map(name => [`${RT}/slot-a/${name}`, 'x'])),
};

test('phone descriptor exposes readAudioSource and setAudioSource', () => {
  assert.equal(typeof phone.readAudioSource, 'function');
  assert.equal(typeof phone.setAudioSource, 'function');
});

test('readAudioSource defaults to f3 and recognises f6 case-insensitively', async () => {
  assert.equal(await readAudioSource(headUnit({ ...installed })), 'f3');
  assert.equal(await readAudioSource(headUnit({ ...installed, [AUDIO_SOURCE]: 'f3\n' })), 'f3');
  assert.equal(await readAudioSource(headUnit({ ...installed, [AUDIO_SOURCE]: 'other\n' })), 'f3');
  assert.equal(await readAudioSource(headUnit({ ...installed, [AUDIO_SOURCE]: 'f6\n' })), 'f6');
  assert.equal(await readAudioSource(headUnit({ ...installed, [AUDIO_SOURCE]: 'F6\r\n' })), 'f6');
});

test('setAudioSource writes f6, removes file for f3 and rejects invalid input or uninstalled state', async () => {
  const files = { ...installed };
  const changes = [];
  const logs = [];
  const nbt = headUnit(files, changes);
  const afterF6 = await setAudioSource(nbt, 'f6', line => logs.push(line));
  assert.equal(files[AUDIO_SOURCE], 'f6\n');
  assert.equal(afterF6.installed, true);
  assert.ok(changes.some(([cmd, data]) => cmd === `cat > '${AUDIO_SOURCE}.tmp'` && data === 'f6\n'));
  assert.ok(changes.some(([cmd]) =>
    cmd === `chmod 644 '${AUDIO_SOURCE}.tmp' && mv '${AUDIO_SOURCE}.tmp' '${AUDIO_SOURCE}'`));
  assert.ok(logs.some(line => line.includes('F6')));

  await setAudioSource(nbt, 'f3', line => logs.push(line));
  assert.equal(files[AUDIO_SOURCE], undefined);
  assert.ok(changes.some(([cmd]) => cmd === `rm -f '${AUDIO_SOURCE}'`));

  await assert.rejects(setAudioSource(nbt, 'aux', () => {}), /Invalid audio source/);
  await assert.rejects(setAudioSource(nbt, '../f6', () => {}), /Invalid audio source/);
  await assert.rejects(setAudioSource(headUnit({}, []), 'f6', () => {}), /Install Android Auto/);
});
