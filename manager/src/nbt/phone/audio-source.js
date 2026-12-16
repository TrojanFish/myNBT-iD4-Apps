// SPDX-License-Identifier: GPL-3.0-only
// read and write the phone package's F3/F6 audio source setting
const { InstallError } = require('#nbt/errors');
const { RT, AUDIO_SOURCE, quote } = require('./paths');
const { ascii, strip, status } = require('./status');

async function readAudioSource(nbt) {
  const { code, stdout } = await nbt.read('cat ' + quote(AUDIO_SOURCE));
  return code === 0 && strip(ascii(stdout)).toLowerCase().startsWith('f6') ? 'f6' : 'f3';
}

async function setAudioSource(nbt, source, log = console.log) {
  if (source !== 'f3' && source !== 'f6') throw new InstallError('Invalid audio source: ' + source);
  if ((await nbt.read(`test -d '${RT}'`)).code !== 0) {
    throw new InstallError('Install Android Auto and CarPlay first.');
  }
  if (source === 'f6') {
    await nbt.put(Buffer.from('f6\n'), AUDIO_SOURCE, '644');
  } else {
    await nbt.run(`rm -f '${AUDIO_SOURCE}'`);
  }
  log(`Audio source set to ${source.toUpperCase()}. Restart the NBT to apply.`);
  return status(nbt, log);
}

module.exports = { readAudioSource, setAudioSource };
