// SPDX-License-Identifier: GPL-3.0-only
// expose the shared phone package to the Apps Manager
const { PhoneRemote } = require('./remote');
const { loadPackage } = require('./payload');
const { install } = require('./install');
const { uninstall } = require('./uninstall');
const { status } = require('./status');
const { readSlots, selectSlot, removeSlot } = require('./slots');
const { readAudioSource, setAudioSource } = require('./audio-source');
const { saveLogs } = require('./logs');

module.exports = {
  payloadFolder: 'phone',
  remote: transport => new PhoneRemote(transport),
  loadPackage,
  install,
  uninstall,
  status,
  readSlots,
  selectSlot,
  removeSlot,
  readAudioSource,
  setAudioSource,
  saveLogs,
};
