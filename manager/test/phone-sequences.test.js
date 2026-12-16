// SPDX-License-Identifier: GPL-3.0-only
// replay recorded head unit answers and compare the commands and the diagnostic archive
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const { join, resolve } = require('node:path');
const { test } = require('node:test');
const { crc32, inflateRawSync } = require('node:zlib');
const { simpleCommands, refused, readsOnly } = require('#nbt/phone/command-safety');
const { RT } = require('#nbt/phone/paths');
const { InstallError } = require('#nbt/errors');
const descriptor = require('#nbt/phone/descriptor');
const { newestLogs, pendingVersion } = require('#nbt/phone/logs');
const { zip } = require('#nbt/phone/zip');
const { scrub } = require('#nbt/phone/privacy');
const fixture = require('./fixtures/phone-sequences.json');

const ROOT = resolve(__dirname, '../..');
const decoded = value => Buffer.from(value, 'base64');

function replay(calls) {
  let index = 0;
  return {
    async execute(command, { stdin, timeout, check }) {
      const expected = calls[index++];
      assert.ok(expected, 'unexpected command ' + command);
      const [text, hash, code, stdout, stderr, seconds, checked] = expected;
      assert.equal(command, text, 'command ' + index);
      assert.equal(createHash('sha256').update(stdin).digest('hex'), hash, 'stdin for ' + text);
      assert.equal(timeout, seconds, 'timeout for ' + text);
      assert.equal(check, checked, 'exit code check for ' + text);
      return { code, stdout: decoded(stdout), stderr: decoded(stderr) };
    },
    done() {
      assert.equal(index, calls.length, 'all recorded commands were sent');
    },
  };
}

function zipEntries(buffer) {
  const end = buffer.length - 22;
  assert.equal(buffer.readUInt32LE(end), 0x06054b50);
  const count = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  const entries = [];
  for (let index = 0; index < count; index += 1) {
    assert.equal(buffer.readUInt32LE(at), 0x02014b50);
    const [length, extra, comment] = [28, 30, 32].map(offset => buffer.readUInt16LE(at + offset));
    const filename = buffer.toString('utf8', at + 46, at + 46 + length);
    const local = buffer.readUInt32LE(at + 42);
    assert.equal(buffer.readUInt32LE(local), 0x04034b50);
    assert.equal(buffer.toString('utf8', local + 30, local + 30 + length), filename);
    assert.equal(buffer.readUInt16LE(at + 10), 8);
    assert.equal(buffer.readUInt16LE(local + 8), 8);
    const dataStart = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const compressedSize = buffer.readUInt32LE(at + 20);
    const bytes = inflateRawSync(buffer.subarray(dataStart, dataStart + compressedSize));
    assert.equal(bytes.length, buffer.readUInt32LE(at + 24));
    assert.equal(crc32(bytes), buffer.readUInt32LE(at + 16));
    entries.push([filename, bytes.toString('base64')]);
    at += 46 + length + extra + comment;
  }
  assert.equal(at, end);
  return entries;
}

test('phone commands and diagnostic archive match their fixtures', async t => {
  const build = join(ROOT, 'build');
  await fs.mkdir(build, { recursive: true });
  const directory = await fs.mkdtemp(join(build, 'phone-test-'));
  t.after(() => fs.rm(directory, { force: true, recursive: true }));
  const { manifest, data } = fixture.payload;
  const { providers, files } = descriptor.loadPackage(zip([['payload/manifest.json', Buffer.from(JSON.stringify(manifest))],
    ...manifest.files.map(({ source }, index) => ['payload/' + source, decoded(data[index])])], new Date(2026, 0, 1)));
  for (const [name, expected] of Object.entries(fixture.scenarios)) {
    await t.test(name, async () => {
      const transport = replay(expected.calls);
      const remote = descriptor.remote(transport);
      const logs = [];
      const waits = [];
      const log = line => logs.push(line);
      const progress = [];
      const run = name === 'uninstall' ? () => descriptor.uninstall(remote, log, ms => waits.push(ms)) :
        name === 'logs' ? () => descriptor.saveLogs(remote, directory, log, new Date(2026, 0, 1)) :
          () => descriptor.install(remote, providers, files, log, (...update) => progress.push(update));
      if (expected.error) {
        await assert.rejects(run, error => error instanceof InstallError && error.message === expected.error);
      } else {
        const result = await run();
        if (expected.archive) {
          assert.equal(result.target, join(directory, 'nbt-aa-logs-20260101-000000.zip'));
          assert.deepEqual(zipEntries(await fs.readFile(result.target)), expected.archive);
        } else if (name !== 'uninstall') {
          assert.deepEqual(progress.filter(([step]) => step === 'copy').map(([, copied]) => copied),
            Array.from({ length: files.length + 1 }, (_, copied) => copied));
        }
      }
      transport.done();
      assert.deepEqual(waits, expected.waits);
      assert.deepEqual(logs.filter(line => !/^(?:Done\.|Slot |\d+ files saved: )/.test(line)), expected.logs);
    });
  }
});

test('the phone command parser and safety net match the Python command corpus', () => {
  assert.ok(fixture.guards.length >= 60);
  for (const [command, commands, reason, reads] of fixture.guards) {
    if (commands === null) assert.throws(() => simpleCommands(command));
    else assert.deepEqual(simpleCommands(command), commands, command);
    assert.equal(refused(command), reason, command);
    assert.equal(readsOnly(command), reads, command);
  }
});

test('phone diagnostic redactions match Python byte for byte', () => {
  for (const [input, output, counts] of fixture.privacy) {
    assert.deepEqual(scrub(decoded(input)), { data: decoded(output), counts });
  }
});

test('slog.txt allows sloginfo/tail read-only, scrubs sensitive bytes, and tolerates failure', async t => {
  const slogCommand = 'sloginfo 2>/dev/null | tail -3000';
  assert.equal(refused(slogCommand), null);
  assert.equal(readsOnly(slogCommand), true);

  const build = join(ROOT, 'build');
  await fs.mkdir(build, { recursive: true });
  const directory = await fs.mkdtemp(join(build, 'phone-slog-test-'));
  t.after(() => fs.rm(directory, { force: true, recursive: true }));

  for (const [code, stdout, expectedSlog, expectPrivacy] of [
    [0, 'io-usb aa:bb:cc:11:22:33\n', 'io-usb aa:bb:cc:xx:xx:xx\n', true],
    [1, '', '', false],
  ]) {
    const transport = {
      async execute(command) {
        if (command === slogCommand) return { code, stdout: Buffer.from(stdout), stderr: Buffer.alloc(0) };
        if (command.startsWith('uname -a;')) return { code: 0, stdout: Buffer.from('QNX\n'), stderr: Buffer.alloc(0) };
        return { code: 1, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) };
      },
    };
    const { target } = await descriptor.saveLogs(descriptor.remote(transport), directory, () => {}, new Date(2026, 0, 1));
    const entries = Object.fromEntries(zipEntries(await fs.readFile(target)).map(([name, b64]) => [name, decoded(b64).toString('utf8')]));
    assert.equal(entries['slog.txt'], expectedSlog);
    assert.equal(entries['privacy.txt'].includes('slog.txt:'), expectPrivacy);
  }
});

test('command safety closes bypasses from 51ea8826 and blocks unknown programs', () => {
  const slot = RT + '/slot-a';
  for (const command of [
    'reboot',
    '/sbin/shutdown',
    'dd if=/dev/zero of=/dev/hd0',
    `rm -rf '${slot}/x';reboot;'y'`,
    `(cd '${RT}');rm -rf /opt`,
    'true&&(rm -rf /opt)',
    'echo x >| /etc/passwd',
    'echo x &> /etc/passwd',
    'echo x >&/etc/passwd',
    'cat "$(rm -rf /opt)"',
    'test -e "`reboot`"',
    `rm -rf '${slot}/x' '&&' cat /opt`,
    'slay natp native_service',
    'slay -f -Q -s TERM natp native_service',
    `cd '${RT}' || rm -f 'x'`,
    `(cd '${RT}') && rm -f 'x'`,
    `cd '${RT}'; rm -f 'x'`,
  ]) {
    assert.notEqual(refused(command), null, command);
  }
  for (const command of [
    `cd '${RT}' && rm -f 'a' && rm -f 'b'`,
    'uname -a; pidin 2>&1 | grep -e native_service',
    `cat '${RT}/logs/a$(b)\`c\`'`,
  ]) {
    assert.equal(refused(command), null, command);
  }
});

test('saveLogs collects watchdog .log files and first/last snapshots of newest freeze', async t => {
  const build = join(ROOT, 'build');
  await fs.mkdir(build, { recursive: true });
  const directory = await fs.mkdtemp(join(build, 'phone-freeze-test-'));
  t.after(() => fs.rm(directory, { force: true, recursive: true }));

  const runScenario = async (listings, files) => {
    const seen = [];
    const transport = {
      async execute(command) {
        seen.push(command);
        for (const [folder, out] of Object.entries(listings)) {
          if (command === `ls '${folder}'`) return { code: 0, stdout: Buffer.from(out), stderr: Buffer.alloc(0) };
        }
        for (const [file, content] of Object.entries(files)) {
          if (command === `cat '${file}'`) return { code: 0, stdout: Buffer.from(content), stderr: Buffer.alloc(0) };
        }
        if (command.startsWith('uname -a;')) return { code: 0, stdout: Buffer.from('QNX\n'), stderr: Buffer.alloc(0) };
        return { code: 1, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) };
      },
    };
    const { target } = await descriptor.saveLogs(descriptor.remote(transport), directory, () => {}, new Date(2026, 0, 1));
    const entries = zipEntries(await fs.readFile(target)).map(([name, b64]) => [name, decoded(b64).toString('utf8')]);
    return { seen, entries };
  };

  const { seen, entries } = await runScenario({
    '/var/dump': 'wd_err_1.log\napp.core\n',
    '/var/dump/save': 'wd_err_0.log\n',
    [RT]: 'freeze-100\nfreeze-200\nslot-a\n',
    [RT + '/freeze-200']: 'snap-1\nsnap-2\nsnap-3\n',
    [RT + '/freeze-200/snap-1']: 'gpu.txt\n',
    [RT + '/freeze-200/snap-3']: 'mem.txt\n',
  }, {
    '/var/dump/wd_err_1.log': 'cpu aa:bb:cc:11:22:33\n',
    '/var/dump/app.core': 'CORE',
    '/var/dump/save/wd_err_0.log': 'old wd\n',
    [RT + '/freeze-200/snap-1/gpu.txt']: 's1\n',
    [RT + '/freeze-200/snap-3/mem.txt']: 's3\n',
  });
  const map = Object.fromEntries(entries);
  assert.ok(seen.some(c => c.includes('/var/dump /var/dump/save; pidin')));
  assert.equal(map['var/dump/wd_err_1.log'], 'cpu aa:bb:cc:xx:xx:xx\n');
  assert.equal(map['var/dump/app.core'], undefined);
  assert.equal(map['var/dump/save/wd_err_0.log'], 'old wd\n');
  const rtPrefix = RT.slice(1);
  assert.equal(map[rtPrefix + '/freeze-200/snap-1/gpu.txt'], 's1\n');
  assert.equal(map[rtPrefix + '/freeze-200/snap-3/mem.txt'], 's3\n');
  assert.equal(entries.some(([name]) => name.includes('freeze-100') || name.includes('snap-2')), false);

  const single = await runScenario({
    [RT]: 'freeze-300\n',
    [RT + '/freeze-300']: 'snap-only\n',
    [RT + '/freeze-300/snap-only']: 'gpu.txt\n',
  }, {
    [RT + '/freeze-300/snap-only/gpu.txt']: 'only\n',
  });
  assert.equal(single.entries.filter(([name]) => name === rtPrefix + '/freeze-300/snap-only/gpu.txt').length, 1);
});

test('newestLogs and pendingVersion handle RAM session logs and unrebooted installs', async t => {
  assert.deepEqual(
    newestLogs(['carplay-2.log', 'carplay-10.log', 'carplay-9.log', 'carplay-last.log', 'other-1.log'], 'carplay'),
    ['carplay-9.log', 'carplay-10.log'],
  );
  assert.equal(pendingVersion('', 'a\n', '', { a: '1.0\n' }), '1.0');
  assert.equal(pendingVersion('running=a\nselected=a\n', 'b\n', '', { a: '1.0\n', b: '1.1\n' }), '1.1');
  assert.equal(pendingVersion('running=a\nselected=a\n', 'a\n', 'version 1.0 (slot-a)\n', { a: '1.1\n' }), '1.1');
  assert.equal(pendingVersion('running=a\nselected=b\n', 'b\n', '', { a: '1.0\n', b: '1.1\n' }), null);
  assert.equal(pendingVersion('running=b\nselected=b\n', 'b\n', 'version 2.0 (slot-b)\n', { b: '2.0\n' }), null);

  const build = join(ROOT, 'build');
  await fs.mkdir(build, { recursive: true });
  const directory = await fs.mkdtemp(join(build, 'phone-ram-test-'));
  t.after(() => fs.rm(directory, { force: true, recursive: true }));

  const files = {
    '/fs/ram3/nbt-aa-native/carplay-2.log': 'old\n',
    '/fs/ram3/nbt-aa-native/carplay-9.log': 'cp9\n',
    '/fs/ram3/nbt-aa-native/carplay-10.log': 'cp10\n',
    '/fs/ram3/nbt-aa-native/nbt_decoder-1.log': 'dec1\n',
    '/fs/ram3/nbt-aa-native/capture-1.log': 'cap1\n',
    '/fs/ram3/nbt-aa-slot-info': 'running=a\nselected=a\n',
    [RT + '/slot']: 'b\n',
    [RT + '/slot-b/version']: '2026.12.16\n',
  };
  const transport = {
    async execute(command) {
      if (command === "ls '/fs/ram3/nbt-aa-native'") {
        return { code: 0, stdout: Buffer.from('carplay-2.log\ncarplay-9.log\ncarplay-10.log\nnbt_decoder-1.log\ncapture-1.log\n'), stderr: Buffer.alloc(0) };
      }
      if (command === "tail -4000 '/fs/ram3/nbt-aa-native/knob.log'") {
        return { code: 0, stdout: Buffer.from('knob aa:bb:cc:11:22:33\n'), stderr: Buffer.alloc(0) };
      }
      for (const [file, content] of Object.entries(files)) {
        if (command === `cat '${file}'`) return { code: 0, stdout: Buffer.from(content), stderr: Buffer.alloc(0) };
      }
      if (command.startsWith('uname -a;')) return { code: 0, stdout: Buffer.from('QNX\n'), stderr: Buffer.alloc(0) };
      return { code: 1, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) };
    },
  };
  const logs = [];
  const { target } = await descriptor.saveLogs(descriptor.remote(transport), directory, line => logs.push(line), new Date(2026, 0, 1));
  const map = Object.fromEntries(zipEntries(await fs.readFile(target)).map(([name, b64]) => [name, decoded(b64).toString('utf8')]));
  assert.equal(map['fs/ram3/nbt-aa-native/carplay-9.log'], 'cp9\n');
  assert.equal(map['fs/ram3/nbt-aa-native/carplay-10.log'], 'cp10\n');
  assert.equal(map['fs/ram3/nbt-aa-native/carplay-2.log'], undefined);
  assert.equal(map['fs/ram3/nbt-aa-native/nbt_decoder-1.log'], 'dec1\n');
  assert.equal(map['fs/ram3/nbt-aa-native/capture-1.log'], 'cap1\n');
  assert.equal(map['fs/ram3/nbt-aa-native/knob.log'], 'knob aa:bb:cc:xx:xx:xx\n');
  assert.ok(map['overview.txt'].startsWith('installed, not running yet: 2026.12.16\n'));
  assert.ok(logs.some(line => line.includes('2026.12.16') && line.includes('Restart NBT')));
});
