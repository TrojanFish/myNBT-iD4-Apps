// SPDX-License-Identifier: GPL-3.0-only
// paths shared by the phone installer and loader
const HMI = '/var/opt/hmi/data/rw';
const RT = HMI + '/NbtAndroidAutoRT';
const PLUGIN = HMI + '/Plugins/NbtAndroidAuto';
const SLOT_FILE = RT + '/slot';
const AUDIO_SOURCE = RT + '/audio-source';
const SLOT_INFO = '/fs/ram3/nbt-aa-slot-info';
// boot.sh's restart guard, this start: blocked when the service stays off
const GUARD_RAM = '/fs/ram3/nbt-aa-guard';
const SLOT_LINK = '/fs/ram3/nbt-aa-slot';
const SLOT_LOADED = '/fs/ram3/nbt-aa-loaded';
// written by the plugin from its first moments on, so it tells that one was loaded in this start
const PLUGIN_LOG = '/fs/ram3/nbt-aa-plugin.log';
const MARK = 'unproven';
const LOCK = 'installing';
const RECORDS = ['state', 'keyoff', 'retry', MARK, 'proven'];
const MAIN = 'libNbtAndroidAutoMain.so';
// without these the loader has nothing to start; a package may bring any further program of its own
const REQUIRED = [MAIN, 'NbtAndroidAuto.xml', 'NbtAndroidAuto_ALL_Texts.zip',
  'NbtAndroidAuto_ALL_Images.zip', 'boot.sh', 'native_service'];
// what packages without slots kept in the runtime folder itself; anything else there is a setting or not ours
const OLD_FILES = ['NbtAndroidAuto.xml', 'NbtAndroidAuto_ALL_Images.zip', 'NbtAndroidAuto_ALL_Texts.zip', 'VERSION',
  'a2i-shim.sh', 'accessory_window', 'boot.sh', 'ca.pem', 'cert.pem', 'decode_runner', 'fifo_http', 'gpu-watch.sh',
  'key.pem', MAIN, 'libnbt_a2i_shim.so', 'native_service', 'nbt_carplay', 'nbt_cluster', 'nbt_decoder', 'nbt_hmi_peek',
  'nbt_hwvideo', 'nbt_knob', 'nbt_reset', 'oneplus_native', 'restart.sh'];
const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";

module.exports = { HMI, RT, PLUGIN, SLOT_FILE, AUDIO_SOURCE, SLOT_INFO, GUARD_RAM, SLOT_LINK, SLOT_LOADED, PLUGIN_LOG, MARK, LOCK, RECORDS,
  MAIN, REQUIRED, OLD_FILES, quote };
