# Supervisor (native_service)

`nbt_native_service.c` is the supervisor of Android Auto and CarPlay on the NBT, installed as
`NbtAndroidAutoRT/native_service` and started by `boot.sh` in `/fs/ram3/nbt-aa-native` (RAM). It owns only its own
child processes and RAM files; the stock io-nme media service and the HMI are never signalled. The pure parts of its
journal and log guard are in `nbt_journal.h`; PC tests are `test_native_journal_host.c` and `test_native_guard_host.c`.

`main` only keeps the order of the steps. The steps live in files of their own:

| File | What it holds |
| --- | --- |
| `startup.c`, `environment.c`, `modes.c`, `decoder_mode.c` | the FIFOs, whole-run programs, environment and mode files |
| `phone_loop.c` | the loop over the phones: gate, no phone, USB reset, switch to accessory mode |
| `apps/android-auto-and-carplay/carplay/launch/carplay_session.c` | a CarPlay session and the count of early runs |
| `apps/android-auto-and-carplay/android-auto/launch/android_chain.c`, `apps/android-auto-and-carplay/android-auto/launch/android_capture.c`, `apps/android-auto-and-carplay/android-auto/launch/android_session.c` | an Android Auto session: video chain, capture, teardown |
| `finish.c` | the end of a run |
| `apps/android-auto-and-carplay/core/supervisor/child.c`, `apps/android-auto-and-carplay/core/supervisor/ended.c`, `apps/android-auto-and-carplay/core/supervisor/decoder.c` | starting and ending child programs, their end in the journal, the kept nbt_decoder |
| `apps/android-auto-and-carplay/core/supervisor/phone_usb.c`, `apps/android-auto-and-carplay/core/supervisor/phone_ignored.c`, `apps/android-auto-and-carplay/android-auto/launch/android_usb.c` | finding the phone on USB, devices left alone, the USB reset |
| `apps/android-auto-and-carplay/core/supervisor/status.c`, `apps/android-auto-and-carplay/core/supervisor/journal.c`, `apps/android-auto-and-carplay/core/supervisor/log_guard.c`, `log_cut.c`, `log_copy.c`, `apps/android-auto-and-carplay/core/supervisor/program_logs.c` | state for the HMI, journal, logs |
| `apps/android-auto-and-carplay/core/supervisor/car_config.c`, `words.c` | drive side and DPI, mode-file lines (the millisecond clock is `apps/android-auto-and-carplay/core/base/clock.c`) |

## What the service does

In a loop, for as long as it runs:

1. Find exactly one phone on USB (`find_phone`).
2. Switch it to Android Open Accessory mode (`oneplus_native --switch-aa <bus> <device>`).
3. Start the video chain of the session: `fifo_http` serves `annexb.fifo` (H.264 from the phone) on
   `http://127.0.0.1:18765`; `decode_runner` plays that URL with the stock Cinemo player into the stock video window;
   `nbt_hwvideo` asks VideoApp (MOST) to show that window in front of iDrive. In decoder mode `nbt_decoder` replaces
   all three.
4. Run the Android Auto session (`oneplus_native --capture-video <bus> <device>`).
5. When the session ends, stop the chain and start over.

`nbt_knob` (iDrive controller) and `accessory_window` (keeps the stock USB stack away from the phone) run for the whole
service life.

Exit status: 2 for wrong arguments, not root, missing runtime directory or a service already running; otherwise 0.

Status for the HMI is `status.txt` (private) and `/fs/ram3/nbt-aa-state` (world readable), see `status_report()`.
The logs of the children and `native.log` are in the runtime directory (RAM) and kept small by `log_guard()` and
`old_logs()`;
`sessions.log` in the package folder (flash) is the journal.

## Mode files

Behaviour switches are files in the runtime directory, written by `boot.sh` or the HMI plugin:

| File | Effect |
| --- | --- |
| `hw.mode` | hardware video path (decode_runner into the stock video window, nbt_hwvideo shows it) |
| `center800` | phone canvas 800x480 1:1 in the middle of the display |
| `split800` | the same at the left edge; iDrive's split screen stays visible on the right |
| `anamorph` | phone canvas 800x480 stretched 1.6x horizontally (the "wide" mode) |
| `res720` | 1280x720 canvas, cropped |
| `gate.mode` | the phone is touched only after the HMI page was opened |
| `decoder.mode` | with nbt_decoder present (boot.sh: always, unless `decoder.off` is in the package) it decodes and shows the picture instead of fifo_http, decode_runner and nbt_hwvideo |
| `decoder.60fps` | ask the phone for 60 fps (boot.sh: unless `decoder.30fps`) |
| `peer.pin` | pin the phone's TLS certificate instead of checking the chain |
| `shadow.path`, `wal.args` | old experimental modes (attic branch), not used by the installed package |

## Picture modes

- The phone canvas is 800x480 (`NBT_VID_RES=1` in the capture). The reference insets 0,240,0,0 are meant for a 1280x720
  canvas and left the phone only the top 240 rows, so the picture filled the upper half only. The insets 0,180,0,0
  leave 800x300, the 8:3 shape of the 1280x480 display, stretched 1.6x both ways. The service does not overwrite an
  inset the caller sets.
- `res720` (hardware mode only): the phone sends 1280x720 and draws into rows 0..479 (the shape of the display); the
  decoder crops these rows. Sharper vertically than 800x300; the capture stays 800x480.
- `center800` (hardware mode only, wins over `res720`): the whole 800x480 canvas 1:1 in the middle of the 1280x480
  display with black bars of 240 px on both sides. No scaling at all.
- `split800`: the same 1:1 picture at the left edge (0..799). iDrive stays visible on the right 480 px, exactly where
  its own split screen (480x480 windows) sits. This is the "16:9" mode of the HMI page.
- `anamorph` (hardware mode only): the phone is told that pixels are 1.6x wider than tall (VideoConfig
  `pixel_aspect_ratio_e4` = 16000) and draws its 800x480 canvas squeezed horizontally; the GPU stretches 800 to 1280
  only horizontally, so the picture fills the display with 480 rows instead of 300. This is the "wide" mode of the HMI
  page.
- Hardware video mode (`hw.mode`): the decoder renders into the stock video window (`decode_runner screen`) and
  `nbt_hwvideo` asks VideoApp for the video connection and shows it in front of iDrive. There is no YUV FIFO, no RGBA
  conversion and no WAL sprite. It takes precedence over `wal.args`.
- Old experimental modes: if `shadow.path` names a file under `/fs/usb0/`, `nbt_live_file` shadows it with the live
  H.264 stream so the stock USB video player plays it; fifo_http, native_frames and decode_runner are not started. If
  `wal.args` exists, `nbt_wal_present` (the decoded picture as a WAL sprite in front of the HMI, arguments from that
  file) replaces native_frames. Both are on the attic branch.

## Decoder mode

`nbt_decoder` (apps/android-auto-and-carplay/runtime/decoder: FFmpeg H.264 on the CPU, shown through the car's INvVideo in iDrive's EARLYVIDEO window)
replaces fifo_http, decode_runner and nbt_hwvideo for each session. The window hides itself while the
`nbt-aa-hidden` file exists. The whole 800x480 canvas is used: full width (anamorph, stretched to 1280x480) or, with
`split800`, 1:1 in an 800x480 window (`--size 800x480`) so iDrive's split screen stays visible on the right.
`center800` is not offered here.

- `decoder.60fps` asks the phone for 60 fps (`NBT_VID_FPS`) and configures the car's stream for 60 (`--fps 60`).
- `decoder.args` holds extra arguments for nbt_decoder (one line, after the service's own).
- `decoder.720` (full screen, the default unless `decoder.800` exists; the boot script writes it): the phone draws a
  1280x720 canvas with its interface in the top 480 rows (inset 0,240,0,0, as NBT-AAD's own default for this panel) and
  nbt_decoder shows those rows 1:1: sharp, instead of 800x480 stretched 1.6x horizontally. It costs 2.4 times the
  pixels to decode on the CPU.
- `decoder.hw`: the car's own hardware H.264 decoder. `decoder.hwfail`, written by nbt_decoder when it gave up on it,
  turns it off until the next boot.
- `NBT_AA_BG_FOCUS=1`: while the page is not on screen no video is decoded. Android Auto: the phone gets video focus
  NATIVE and pauses its video (`aa_video_capture.cpp`). CarPlay: nbt_carplay drops the frames (`apps/android-auto-and-carplay/carplay/screen/screen.c`). Back on
  screen both send a fresh key frame. `decoder.bgvideo` keeps decoding.

### Decoder mode at boot

With the phone already plugged in, a nbt_decoder started about 19 s after boot (the plugin starts the service as soon
as iDrive loads it) showed its first pictures from 23 s on, and from about 26 s every upload waited 3 s
(`VideoFrame` 0x800f0053) for good. At 26 s iDrive logs `MARKER HMIReady` and its navigation guidance viewer attaches
its views; a decoder started after that works. So right after boot the phone is not touched until `MARKER HMIReady` is
in the system log, plus `decoder.delay` seconds (default 2). Later starts (mode change, service restart) do not wait:
after 90 s of uptime the check is skipped, and the wait ends at 60 s of uptime at the latest.

### Decoder kept across runs

nbt_decoder outlives the service, because its car stream can be set up once per boot only. A second nbt_decoder after
a service restart got no picture: the window server kept the first stream's window (slog `window 1024 ... already
allocated`, `buffer increment mismatch`), the car's decoder ran out of surfaces after 41 pictures (`VideoDecode`
0x80110053), and without closing the stream first the head unit went down (unplug the iPhone, restart the service,
plug in). So the service leaves the decoder running when it stops, and the next run takes it over when its arguments
are the same: `decoder.pid` and `decoder.argv` in the runtime directory. For the same reason starting and killing the
decoder for every session froze the iDrive display when the phone was plugged in again, so it is started once and kept
across sessions, and started again only if it ended. `decoder.streamed` (written by nbt_decoder with its car stream)
tells that a stream already existed in this boot; a new decoder then gets no picture until a reboot, and the state
file says `reboot=1` for iDrive's page.

## Audio

Android Auto sound: the media channel (9) is offered to the phone and its sound goes to the selected io-amp input:
`input_multich_0` (8 channels at 44.1 kHz) for F3, or `input_stereo_1` (stereo at 48 kHz) for F6. F3 is the default.
F6 can be selected in iDrive under Settings > Advanced > Audio source; it is refused by some cars with rear-seat
screens (GitHub issue #73). The same selection applies to CarPlay.

- nbt_knob treats f3 as the Android Auto audio source: play and NAV in Android Auto switch to it, leaving it pauses
  the phone, and iDrive's AUX is left alone.
- Choosing the source in iDrive (cars with Online Entertainment coded have its row in Multimedia) brings the picture up
  (`NBT_AUX_OPENS_AA`).
- The file `media-jack` in the runtime directory restores the cable setup: no media channel (the phone plays on its own
  jack), the Android Auto source is AUX (bb) and choosing AUX opens Android Auto.
- Channel 8 stays a GUIDANCE sink: the NBT-AAD SDR builder retypes it to SYSTEM_AUDIO in its Bluetooth audio mode, and
  without Bluetooth audio the phone then spoke the navigation prompts on its own speaker.
- Prompts while another source plays go to `input_stereo_3` over connection b8 (nbt_knob builds it); the file
  `prompts-off` limits them to Android Auto's own source.

## TLS trust

The phone's certificate must chain to `ca.pem`, the Google Automotive Link root (valid until 2044) behind every
Android Auto phone; validity and key usage are still checked. There is no per-app leaf pin, because a pinned leaf would
break with another phone or an Android Auto app update. `peer.pin` (`sha256:` and 64 hex digits) restores a pin.

## Phone detection

Any Android phone is accepted, there is no list. Every USB device is a candidate except:

- the head unit's own devices: the PEIKER telematics 2239:f004 (vendor 0x2239), always on bus 0 address 1;
- Apple (0x05ac, no Android Auto), hubs (class 0x09), and the communication, HID, audio, mass-storage and video device
  classes;
- devices that already answered the AOA probe with "not supported" (ignored until they are unplugged).

Accessory mode is 18d1:2d00, or 18d1:2d01 with USB debugging on. Exactly one candidate is required. With nbt_carplay
in the runtime directory, decoder mode and no `carplay.off` (`apps/android-auto-and-carplay/docs/CARPLAY.md`), an Apple device is a candidate too.
The wireless CarPlay bridge board (vendor 0x1d6b, gadget 1d6b:0104, `apps/android-auto-and-carplay/docs/WIRELESS-BRIDGE.md`) is accepted whatever its
class.

## Driving side

CarPlay's dock and Android Auto's rail are on the driver's side. It is decided before every session; the first source
found wins:

1. `NBT_DRIVE_SIDE=left|right` in the service's own environment (by hand);
2. the package file `drive-side` (`left` or `right`, a lasting override);
3. `DRIVE_SIDE_CAR` (`left` or `right`, written by whatever reads it from the car);
4. otherwise left, with a log line.

Where the car keeps its driving side is not known yet (vehicle order, coding, a MOST or DSI property;
`apps/android-auto-and-carplay/docs/CAR_INPUTS.md`, `CAR-INPUT(drive-side-source)`), so nothing writes `DRIVE_SIDE_CAR` yet. The result goes to the
children: `NBT_DRIVE_SIDE` for nbt_carplay (`/info rightHandDrive`), `NBT_DRIVER_POSITION` 0 or 1 for the Android Auto
core (service discovery field 6, `apps/android-auto-and-carplay/android-auto/patches/nbt-aad-sdr_builder-driver-position.patch`), and
`DRIVE_SIDE_FILE` (`left` or `right`, then `from=...`), where nbt_decoder places its overlays clear of the bar.

## Android Auto DPI

The density of the phone's interface in the service discovery (`NBT_VID_DPI` for the core, its fields 5 and 9:
`apps/android-auto-and-carplay/android-auto/patches/nbt-aad-sdr_builder-pixel-aspect.patch`). It is decided before every Android Auto
session: the package file `interface-dpi` (the plugin's gauge, 100 to 200), else the DPI boot.sh started the service
with (150, 140 in the classic picture mode, or `mode.dpi` and `vid.dpi`). The phone takes it only when it connects, so
a change during a session comes with `RECONNECT_FILE` (the plugin): the session ends and the phone connects again.
CarPlay takes no DPI.

## Session journal: write policy

- A file over 32 KB is renamed to `sessions.log.1` before the next line, so there are two files at most. The
  installer's "Save diagnostic logs" collects both.
- The file is opened, written with one `write()` and closed for every line: no descriptor of it is open across a
  `fork()`, and the rename needs nothing reopened.
- There is no `fsync()`. How long one takes on this flash is not known, and the "session N start" line is written on
  the way to a connection. The disk drivers write delayed data after 2 s (`delwri=2` on the head unit), and a session's
  start is written well before its first picture (GitHub #82: a reset about 6 s after that).
- How long a line takes to write is not measured on the head unit. A write of `JOURNAL_SLOW_MS` (50 ms) or more is
  followed by one line with its length, so logs from cars show it.
- Every failure is ignored: the journal never stops or ends the service. No phone name, serial number, MAC address or
  VIN is ever written to it.

## Log guard

The runtime directory is a RAM disk shared with the car's own programs, and a program that logs in a loop could fill
it. Every log the service gives a child (`child_spawn`) and its own `native.log` (`own_log_appends`) is opened with
`O_APPEND` and looked at every 5 s (`log_guard`, from `status_report`). One over 128 KB is copied to `<name>.1` (the
first time to `<name>.head`, so a log's beginning is kept) and cut to 0 bytes (open with `O_TRUNC`, as `child_spawn`
does). The program that writes it keeps its descriptor and goes on at the new end.

- It is not verified on the head unit's RAM file system that an `O_APPEND` writer really goes on at the new end after
  the cut. A writer that does not goes on at its old place, and everything before that place is a gap that reads as zero
  bytes. So once a cut file has been written again its first byte is read: a zero byte means "not appended", and that
  file is never rotated again (one journal line). A log that simply grows fast begins with text and is cut again and
  again, which is what the guard is for. The same "never again" applies after a cut that failed. A first byte that
  cannot be read decides nothing: the next look asks again.
- RAM comes before the log's text: a copy that cannot be written (RAM disk full) does not stop the cut, and at most
  `GUARD_COPY_BYTES` are copied, however large the file got between two looks (`<name>.head` has the log's beginning,
  `<name>.1` its end). What the program writes between the end of the copy and the cut is lost; the copy runs to the
  file's end, so that is a moment.
- One journal line is written for a log's first cut, for a cut that took `GUARD_SLOW_MS` or more and for one whose copy
  failed or was bounded: at most `GUARD_SAID` lines per log.
- A log whose program is gone is left as it is: it cannot grow, and its end stays where it is looked for.
- Logs of one session, `<kind>-<N>.log`: when a session starts, those of sessions older than the last two are deleted
  with their parts (`old_logs`). Only logs this run created (they are in `g_logs`) are deleted, by their exact names,
  without looking into the directory. Two kinds of log stay whatever their age: the newest of each kind (boot.sh's
  `keep()` copies the newest capture, decoder, hwvideo, nbt_decoder and carplay log to flash; an nbt_decoder that
  outlives its session is covered too, because `decoder_ready` starts another one with a newer log only after it
  ended), and one whose program's process group still exists (`kill(-group, 0)`): somebody may still write it.
- `native.log`: boot.sh starts the service with `>$R/native.log 2>&1`, without `O_APPEND`, and `log_guard` may only cut
  a file written with `O_APPEND`. So stdout and stderr are opened again on it with `O_APPEND`, each only if it is that
  very file now (same device and file number), and only then is `native.log` watched.
- The guard runs whenever a state is reported again (every state is, at least every few seconds), not when the state
  changes: around a change the service measures time (how long a run of nbt_carplay took decides "ended early"), and
  what a cut takes must not be part of that.

## Logs of the programs

Each log starts with one line saying what wrote it: the log's name, the date, the package version and slot
(`NBT_AA_VERSION` and `NBT_AA_SLOT`, from boot.sh) and the command line.

Persistent logging (Advanced > Logging in the HMI, off by default; boot.sh sets `NBT_AA_LOG_DIR` to the package's logs
folder when it is on): the logs of the session programs (`LOG_KINDS`) go there instead of RAM and are written as they
happen, so they survive a crash or a sudden restart of the head unit (a graphics driver crash once took the session's
logs with the RAM). That folder and the one of the start before (`logs.prev`, boot.sh) are kept under `LOG_LIMIT`:
before each session log is opened, the oldest session logs go first, never the newest of a kind, which may still be
written. A CarPlay session writes about 4 KB a minute, so the limit is rarely met.

## Status

`status.txt` is private; `/fs/ram3/nbt-aa-state` is a world-readable copy with `state=..` and `phone=0|1` for the HMI
plugin (`aa_entry_plugin`). It is rewritten at least every 2 s while the service runs, so a stale file means the
service is down. States: `waiting_for_phone`, `several_devices`, `waiting_for_hmi`, `connecting`, `unsupported_device`,
`replug_required`, `starting_decoder`, `running`, `draining`, `stopped`.

The session's stage for the HMI page is one line in `nbt-aa-step`, replaced at each stage. The session programs
(nbt_carplay, oneplus_native) go on writing it, `ready` once the first picture arrived (the page then shows "Device
connected"). It is removed when the service's state leaves the session.

## Session journal

The journal is `/var/opt/hmi/data/rw/NbtAndroidAutoRT/sessions.log` on flash. One line per event:

```
<seconds since boot>.<ms> <text>
12.345 service start pid=1234
29.200 session 7 start kind=carplay bus=0 dev=2
857.900 session 7 end kind=carplay session_ms=828700 exit=0 by=self result=UNPLUGGED phase=VIDEO ran_ms=828100
```

Rules:

- At most 30 lines are written in any 60 seconds. Lines left out are counted and the next written line ends with
  `(+N lines not written)`.
- Text outside printable ASCII becomes `?`, so a line is always one line of plain text.
- A line is at most `NJ_LINE` (512) bytes with its newline.
- A wait status is written as `exit=N`, `signal=N`, or `status=0x...` with the raw value.

### Summary of a CarPlay session

nbt_carplay ends its log with `<time> summary: result=<CODE> phase=<PHASE> key=value ...`. The service reads the last
`NJ_SUMMARY_TAIL` (600) bytes of that log and copies what follows `summary: ` into the end line of the session. The
journal is on flash and must never hold the name or number of a phone, so only text of the exact shape nbt_carplay
writes (`cp_summary_text`) is taken:

- In front of the mark, back to the start of the line, there may only be the time: digits, `.` and spaces. A line of
  another kind that quotes the mark has text there and is not taken.
- After the mark come words with single spaces between them: `result=` and `phase=` with capital letters, digits and
  `_`, then words of the form `<small letters and _>=<digits>`.
- A last word that does not have this shape is left out. So is a last word that may be cut, because no end of line
  follows it (the program ended inside its last write, or the line is longer than the buffer): a number cut short is
  another number.
- Any other word that does not have the shape means the line is not taken at all.

At most `NJ_SUMMARY_MAX` (320) characters are taken.

### Per-session log names

The service names the logs of a session `<kind>-<N>.log` (kinds: capture, decoder, hwvideo, nbt_decoder, carplay).
Logs of sessions N-3 and older are removed when session N starts; `window.log`, `knob.log` and similar names are never
touched.

## Tests

Both tests run on a PC; the build line is at the top of each file.

- `test_native_journal_host.c` checks `nbt_journal.h`: the line format, the limit of 30 lines per minute with its
  `+N` note, what is taken from the end of nbt_carplay's log, the text for a wait status and the per-session log names.
- `test_native_guard_host.c` runs the size guard of the RAM logs with real files and real writers (needs `fork()` and
  POSIX files, so Linux or QNX). It checks that:
  - a log over the limit written with `O_APPEND` is copied whole to `<name>.head` and cut, and its writer goes on at
    the new start;
  - a log that grows faster than the limit between two looks is cut again and again (to `<name>.1`) and never
    switched off;
  - a log whose writer does not append (a gap of zero bytes after the cut) is never rotated again;
  - a copy that cannot be written does not stop the cut;
  - a very large log is cut with a bounded copy;
  - a log whose program is gone is left alone;
  - the journal gets its lines.

  The behaviour of the head unit's RAM disk itself is not checked.

