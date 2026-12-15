# hmi-plugin - libNbtAndroidAutoMain.so

The "CarPlay / Android Auto" app: an iDrive plugin (its place in iDrive is the XML's `applicationType`). It lives in a
slot, `NbtAndroidAutoRT/slot-a` or `slot-b`, and is loaded by the loader `libNbtAndroidAuto.so` (`apps/android-auto-and-carplay/runtime/hmi-loader`:
slot selection, strike accounting and the USB stick).

The picture is not drawn by this page: nbt_decoder shows the car's video window in front of the HMI.

## Overview

- The main page is the hold state 13, iDrive's TerminalUI page type, always in full screen. The entry and the start at
  boot open it directly. The picture flag is cleared (`/fs/ram3/nbt-aa-hidden` removed): the page shows the picture
  while a session runs, else the connection status (from `/fs/ram3/nbt-aa-state`, written by native_service at least
  every 2 s) and "Press OPTION for ... Settings" under it. Its focus creates `/fs/ram3/nbt-aa-request` (native_service
  waits for it while "Connect automatically" is off).
- OPTION there opens iDrive's option panel with Settings (page 40), Advanced (42) and "Reset values" (44) behind it.
- Bringing Android Auto / CarPlay to the front moves iDrive to the inert hold state 13, where controller turns,
  pushes and tilts do nothing in iDrive (nbt_knob forwards them to the phone). It is the same idea as the NBT-AAD
  reference rhmiapp state 13 and iDrive's own ST_CarPlay state.
- In full screen iDrive gives the page the controller, so tilts and BACK stay on it (no re-holds after BACK or tilts).
- MENU, MEDIA, NAV, COM, MAP and OPTION leave the page the iDrive way: the picture hides, the session keeps running in
  the background, and the entry brings it back at once.
- "Reboot" (Advanced; page 33 asks, Yes leads to the inert page 34, No back to 42) reboots the head unit with
  `nbt_reset` (UDS `11 01` to the head unit's own diagnostic server).
- "Logging" (Advanced, page 56) switches persistent logging on or off and shows in grey what it has kept.
- Hold states 13..20 are nested. Loop guard: at most 10 hold events per minute (1 per second).
- There is no menu entry (applicationType CarSharing, application 16; ConnectedDrive is left alone). A long BACK and
  "Open when connected" open the hold state 13.

Checked in the car's libraries: `PluginApp::triggerEvent(unsigned)`, `updateModel(unsigned, TextID const&)`,
`TextID(unsigned)` = `ID(id, 0x28)` (libCoreFramework.A.so). `focusEvent` and `parentId` are known to HmiMain3D. The
PluginApp constructor, `addHandler(state, 1, ...)` focus events and `post()` follow the PNG pipeline experiment
(`experiments/png-pipeline/dynamic_image_plugin.cpp` in the attic branch).

## BACK

iDrive's BACK goes back in iDrive's history, also from the deepest hold level (the log shows "hold focus 0, level 7",
then "page left", never level 6), so it left Android Auto while the phone went back as well. nbt_knob writes the
`kLeave` flag on the driver's BACK while the picture is on screen. When the page is left within 2 s of it, the Checker
brings Android Auto back with one hold event.

## TerminalUI

The hold state 13 is a `<terminalUI>` state (iDrive's `CTerminalUIState`, the page type of the stock TerminalUIApp).
Its property 13 is `TERMINALUI_FULLSCREEN` (HmiMain3D `CTerminalUIState::setProperty`, 0x896338e in the car's build:
property id minus 11 indexes its jump table; 13 with a bool true calls `changeToFullscreeenView`, false calls
`changeToNormalView`). It is set on every focus of state 13. Its raAction 726 is what the state sends for the
controller events it takes (`onViewEvent`, `mapKeyCodeToA4AParam`); the plugin only counts and logs them.

In full screen the state also keeps MENU and BACK from iDrive (OPTION, COM, MEDIA, NAV and MAP still reach it). On MENU
and on a long BACK (a short one goes to the phone) nbt_knob writes `kTuiKey`. KeyWatch (every 100 ms while the hold
state has the focus) then sets the property back to false (`changeToNormalView`, so iDrive gets its keys again) and
answers with `kRekey`, on which nbt_knob sends that key to iDrive once more.

## Opening the page

`hold()` sends actionEvent 785, which performs combinedAction 727 = raAction 728 (logged) + hmiAction 729 to the hold
state 13, as if the driver had chosen the entry. HmiMain3D's `CActionEvent::perform` refuses only a plain hmiAction
and has no use counter. Focus events do not work as a way in: `CFocusEvent::perform` refuses each focus event from its
11th use on, iDrive often ignores every second one, and with the TerminalUI hold state in the app it ignores every
focus event until one of the app's pages has been opened.

## Status line of the hold state

iDrive covers the start of the line in full screen, so the status texts of model 761 have leading spaces: ids
`kHoldPadFirst` and up, in the order of `kHoldPadOf` (`make_aa_entry_resources.py`, `HOLD_STATUS`). Under it, on two
lines, model 762 "Press OPTION for" (XML) and model 763 "Settings." (XML, text 79) have the same leading spaces.

## Session stage

While native_service's state is a session being set up (connecting, starting, running) and `/fs/ram3/nbt-aa-step`
names a stage (not "ready"), label 1084 shows it in place of label 41, on two lines (1084, 1085; words wrapped at
`kStepWidth` characters, English only), with the same leading spaces. Otherwise label 41 shows the status and 1085
stays empty. native_service, nbt_carplay and oneplus_native write the file (`apps/android-auto-and-carplay/docs/FORK-CHANGES.md`); "ready" is written
when the first picture arrives. iDrive shows the end of a label that is too long for it: in the emulator a line of 34
characters lost its start, 31 did not; 30 leaves room for wide letters.

## Pages and settings

Checkboxes are raActions (`PluginApp::addHandler(action, delegate)`): the plugin flips the flag file and sets the
raBoolModel. Flags are read live by their users (native_service before every connection, nbt_knob on every BACK,
nbt_decoder every second); those marked * only apply after a reboot. The first number after a text is its label id and
the second the model id. Names in parentheses are flag files in `NbtAndroidAutoRT` (or the decoder option) that
the checkbox sets.

Settings, page 40:

- [x] Connect automatically when a device is plugged in (827 / model 790): no gate-on in the package. Unticked, the
  phone waits until the page is opened (`kRequest`).
- [x] Listen to CarPlay / Listen to Android Auto (828 / 791, its text by the phone, the only one): ticked while the
  main source is Android Auto's / CarPlay's (nbt_knob's `nbt-aa-source` against `nbt-aa-auxsource`). A click asks
  nbt_knob (`nbt-aa-listen`) for that source and play; greyed out without a session.
- [x] Resume playback when coming back (1110 / 1109, `resume-back-off`): nbt_knob resumes source and playback when
  returning to CarPlay / Android Auto if it was playing when the driver left.
- [x] Hold BACK button to open CarPlay / Android Auto (`hold-back-off`; also without a session).
- [ ] Display Trip / Vehicle overlay (`panel-at-start`; also switches on / off at once).

Advanced, page 42. The rows that open a page come first, then the checkboxes, Android Auto DPI and Reboot last. The
pages they open repeat the row's question in grey. A grey note ("* = after a reboot") is the last entry.

- Open when connected: Never / At startup / Always (selection page 46, `open-on-connect` "never" / "always"; at
  startup = no file, nbt_knob).
- [x] Resume playback when connected (`resume-off`, nbt_knob: our source and play at each session start).
- [x] Hold voice button for Siri / Android assistant (`voice-off`, nbt_knob).
- Audio gain: -24 .. +24 dB, a gauge (see `kGain`; `audio-gain` in dB; 0 = no file; live preview on scroll through
  changeAction 1111).
- [x] Show volume changes in CarPlay / Android Auto (`decoder.novolume`).
- Driver side: Automatic / Left / Right (page 48, `drive-side` "left" / "right", native_service).
- Color scheme: Automatic / Day / Night (page 49, `color-scheme` "day" / "night").
- Trip / Vehicle overlay position: Right / Left (page 51, `decoder.altoverlay` "left": nbt_decoder's trip box on that
  side, clear of the phone's navigation bar).
- Audio source: F3 / F6 (page 58, `audio-source`; F3 is the default and F6 applies after a reboot).
- [ ] Always mute audio when announcing navigation (`prompts-mute`: prompts always go over b8, muting CarPlay /
  Android Auto music instead of mixing and ducking it).
- [x] Play CarPlay audio without resampling (`audio-resample`: nbt_carplay's mix at the main output's 44.1 kHz, from
  the next session on).
- [ ] Use large Trip / Vehicle overlay (`decoder.panelsize` "full").
- [x] Use entire display width * (`split800`).
- [ ] Decode picture from device in software * (`decoder.sw`).
- [ ] Limit display rate to 30 FPS * (`decoder.30fps`: the phone is asked for 30 fps).
- [ ] Show frame rate overlay (`decoder.showfps`).
- [ ] Prefer rounded corners in CarPlay / Android Auto (`carplay.rounded`, from the next connection; it only changes
  CarPlay).
- [ ] Always keep telephone connected via Bluetooth * (`maintain-bt-on`, unticked by default: the CarPlay-only call
  mode and no natp shim, from the next boot; boot.sh).
- Forward to CarPlay / Android Auto: MEDIA, TEL (its text by the ticks; page 50): [ ] MEDIA opens current music app
  (`media-to-phone`), [ ] TEL opens Phone app when no telephone in iDrive (`tel-to-carplay`), [ ] NAV opens current
  navigation app (`nav-to-phone`). The key opens the phone's own app (nbt_knob; see `redirectJump`).
- Logging (page 56, see below), the last row before the checkboxes.
- [ ] Steering wheel button shows Favourites first (`favourites-first`: in the CarPlay-only call mode the PHONE key
  shows the iPhone's favourites first in the cluster; greyed out while Bluetooth is kept).
- [ ] BMW app in ... opens button 8 (`bmw-to-fav8`: the car's icon in CarPlay / Android Auto presses favourite 8
  instead of MENU).
- [x] Restore audio source when disconnected (`restore-source-off`).
- [ ] Hide CarPlay / Android Auto picture (debug) (`decoder.debuginteraction`: nbt_decoder keeps the picture hidden,
  so iDrive's behaviour on the app's pages can be watched).
- Android Auto DPI: 100 .. 200, a gauge (see `kDpi`; `interface-dpi`; boot.sh's DPI = no file; a change reconnects a
  running Android Auto session).
- Reset, page 44: Yes / No (removes every flag and selection file, then both go back to page 42).
- Reboot (pages 33 / 34).

About, page 52: in grey the name, the copyright, the link and the licence, then each slot's version with the one in use
marked (raDataModels, `aboutModels`), then one button, "Reboot and use slot B" (A when B is in use). Page 53 asks, Yes
leads to page 34 as Reboot does. When the reboot starts (`sysGoFocus`), a successful selection write clears the
chosen slot's `state`, `proven`, `keyoff` and legacy marks so it starts fresh and unproven. The button is greyed out while
that slot is empty.

## Slot and settings folder

The loader writes the running slot to `/fs/ram3/nbt-aa-slot-info` (`running=a`). boot.sh, nbt_reset and the other
programs of this version are in that slot's folder; the settings stay in `kPkgDir`, shared by both slots. When the
plugin was not loaded from a slot (no such line), `kPkgDir` itself is used.

## PluginApp ABI notes

- `Parcel` (libCoreFramework): 0x14 bytes `{data, size, capacity, allocator, position}` (`Parcel()` at 0xbd46).
  `Parcel(bool)` is used only for `setProperty`; those parcels are created once and kept (no exported destructor).
  A Parcel holds its values big-endian, without tags (`readInt32` at 0xc02e).
- `TextID(unsigned)` is `ID(id, 0x28)`: `{u32 id, u32 type}`, trivially destructible.
- `addHandler(action, delegate)` is an raAction's handler: the command map that `PluginApp::invokeCommand(action id,
  parcel)` calls (libAppFramework.A.so).
- `updateModel(unsigned, const char*)` sets an raDataModel's text, as BMW's own pages fill labels such as "BT Name:".
- `start()` takes state 0/4 to 1 and starts `PluginAppHandler` (the queue of `post()`ed runnables is served from
  then on); the HMI calls it only when the page is first opened.
- `stop()` deactivates if active, finalizes, stops `PluginAppHandler`, waits for its semaphore and unregisters from
  the dispatcher. `~PluginApp` only calls `deactivate()` in state 2 and skips `stop()`.
- `setProperty(component, property id, value)`: RHMI property ids 1 enabled, 2 selectable, 3 visible (as in
  BimmerGestalt's RHMIProperty).

## OPTION panel

The hold state's `optionComponents` (XML) give iDrive's own option panel, titled by model 759, with only Settings (829
leads to page 40). A focus event to page 40 on OPTION is ignored: iDrive's OPTION takes the focus.

## Old setting files

"Reset values" removes the files of `kFlagFile` and these old ones: `maintain-bt-off` (Maintain Bluetooth, when it was
on by default), `call-to-carplay` ("CALL to CarPlay when BT off"), `decoder.panelpage2` (the overlay's "Vehicle" page
kept by the cluster's overlay menu, nbt_knob), `carplay.480` (the legacy 480p option, from before in-place hardware
decoder reconfiguration made 480p CarPlay the default) and a few older flag names.

## Selection pages

A row in Advanced, its text showing the choice ("Driver side: Automatic"), opens a page of radiobuttons: iDrive's
one-of-many look, a checkmark with no box. The checkbox class is underneath, so the plugin keeps exactly one ticked and
ticks the chosen one again if a click unticked it. A pick writes the package file (none for the default), sets the
row's text and goes back to Advanced (BACK, as after Reset). Option i has action `firstAction + i`, raBoolModel
`firstModel + i` and row text `firstText + i`.

## Audio gain

A gauge (component 930) in place of the row and its selection page 47. Its raGaugeModel 933 holds the level in dB
(-24 .. +24, increment 3, as the XML says). Its changeAction 1111 fires on every rotary step, so the plugin writes
`kGainLive` in RAM (polled every 50 ms by cp_audio and aa_media_out) and updates text model 932 ("Audio gain: +3 dB",
texts 175 .. 191) at once. raAction 931 commits `audio-gain` on flash (none for 0 dB) and removes `kGainLive`. The gain
is a `Choice` for `choiceGet` / `choiceSet`, without actions or option models.

## Android Auto DPI

A gauge (component 1104) like Audio gain's, for the DPI of Android Auto's interface (the size of the phone's
interface). CarPlay takes no DPI, only the screen's physical size, and the ChairPlay measurement showed that 100 or
400 mm wide draw the same picture. The gauge has raGaugeModel 1107 (100 .. 200 DPI, increment 10), raAction 1105 and
text model 1106 ("Android Auto DPI: 150", texts 164 .. 174).

The package file `interface-dpi` is absent for the DPI that boot.sh starts native_service with
(`/fs/ram3/nbt-aa-dpi-boot`: 150, 140 in the classic picture mode, or `mode.dpi` / `vid.dpi` by hand); that DPI is the
gauge's default (`kDpiBoot`). native_service gives it to every Android Auto session (`NBT_VID_DPI`). The phone takes a
DPI only when it connects, so a change during an Android Auto session asks native_service to connect again
(`kReconnectFile`): ByeBye, a USB reset of the phone and a new session with the new DPI (a few seconds without picture
and sound).

## Logging page

Page 56. [ ] Enable persistent logging * (`session-logs` in the package, off by default). boot.sh reads it at the next
start of the service: the session programs' logs go to the package's logs folder instead of RAM, and native_service
keeps that folder and `logs.prev` under 20 MB (`apps/android-auto-and-carplay/python-installer/payload/slot/boot.sh`). Under it, in grey and only while
logging is on or was on at this start (`/fs/ram3/nbt-aa-logging`, boot.sh): whether it runs ("since the last start",
"starts after a reboot", "stops after a reboot"), the sessions logged (CarPlay's and Android Auto's session logs in
`logs` and `logs.prev`), the space the two folders take of the 20 MB, and the free and whole size of the storage they
are on. The lines are free text, English only, read at each focus of the page and after each tick; nothing runs in the
background.

## Page titles by phone

The page titles (model 759, `TargetPoll`) and the "Listen to ..." checkbox (model 757, `showModels`) follow the phone
that is connected. The entry button (model 3) stays "CarPlay / Android Auto": when its model is changed at run time,
iDrive ignores every focus event of the app after a boot until the app has been entered by hand.

## Hold states

Tilts left acted as BACK and tilts right opened the split screen; each was undone with a focus event (`triggerEvent
52`). After a few dozen of them the HMI stopped honouring the event and the picture was gone until a reboot. The answer
is inert hold states: `kHoldCount` nested states (13 up, each the parent of the next; the focus event targets the
deepest). With a TerminalUI page in full screen, which keeps the controller and BACK from iDrive itself, one hold state
is enough and the re-holds after BACK, tilt left / right and side panels are not needed. Hold events are sent only for
show requests (a long BACK, start at boot, calls, NAV), as actionEvent 785.

The Checker decides shortly after a hold state lost the focus:

| What happened | Result |
| --- | --- |
| another hold state has the focus (BACK climbed a level) | nothing |
| a hard key was pressed (flag from nbt_knob) | hide |
| a hold state is still visible (side panel, popup) | one re-hold (rate-limited), else wait |
| anything else (MENU, MEDIA ... left the page) | hide |

The Verifier is the safety net: 2.5 s after a re-hold attempt a hold state must have the focus, otherwise the picture
is hidden, so turns and presses never drive an invisible iDrive page underneath.

## Question pages

After a question page the plugin goes back to the page before: to 40 after "Reset" (Yes or No), to 42 after "Reboot"
(No), to 52 after "Reboot and use slot A / B" (No). It sends the BACK key as the driver would press it (nbt_knob sends
it through `/fs/ram3/nbt-aa-hmi-key 02`), because focus events to the page before are not taken from the question page
(ten in a row, none took). 1.2 s later it is logged whether that page has the focus (`menuMask`).

## Show request

A program creates `/fs/ram3/nbt-aa-show`; the poll removes it and, while Android Auto runs, sends actionEvent 785
through `hold()` (rate limit and loop guard apply) to bring the picture to the front from wherever iDrive is, also while
another application is in front. The poll starts 5 s after the plugin is created, so it also serves "Start at boot"
before the page was ever opened, and again from the focus handlers.

The file may name why: "call" (nbt_carplay's ring) or "back" (nbt_knob: a long BACK, "Hold BACK button to open ...").
"back" opens the page also without a session; it then shows its status (connect a phone). Every other request (start
at boot, calls, NAV, the parking return) is ignored without a session.

## Early start

Nothing `post()`ed runs before the page is first opened, because the HMI calls `PluginApp::start()` only then, so the
show request did nothing at boot. `create()` calls `start()` itself. A later `start()` from the HMI finds state 1 and
returns true; `init()` and `onInit` still come from the HMI.

## Car data (CDS)

The CDS properties `driving.gear` and `sensors.PDCStatus` (names from NBT-AAD's EVO app) are subscribed 3 s after
`create()`. Every change goes to the plugin log and to `/fs/ram3/nbt-aa-gear` and `/fs/ram3/nbt-aa-pdc`. Both exist on
the NBT: `{"PDCStatus":1}` means the parking assistant is on screen, 2 means off; gear reads `{"gear":15}` in P.

When PDCStatus becomes 1 while the picture is on screen (no `nbt-aa-hidden` yet: the PDC value comes about 150 ms before
the page loses the focus), its end (2) creates the show request, so Android Auto comes back; otherwise iDrive returns to
its last screen, not to Android Auto.

## Night mode

The core advertises the NIGHT_MODE sensor but nothing fed it, so the phone always got day (Waze stayed white at night).
NBT-AAD's `vehicle.dayNightChangeOver` answers `{"error":400}` on this NBT: HmiMain3D's CDS table has no day/night
property. `controls.headlights` (`{"headlights":%d}`) is used instead and goes to `/fs/ram3/nbt-aa-headlights`, read by
the session: headlights on means night.

## Parking assistant

- On: the Checker sometimes saw the hold page still visible under it and took the focus back, so the picture covered the
  parking assistant. The picture is hidden at once and nothing is held while the assistant is on.
- "Was Android Auto on screen": iDrive takes the focus from our page about 0.9 s before PDCStatus becomes 1, so the
  hidden flag alone says no. Our page losing the focus with the picture shown less than 3 s before counts too.
- Off with its button: iDrive returns to the application it saved when the parking screen opened (HmiMain3D,
  `apps/android-auto-and-carplay/docs/PARKING-RETURN.md`). As applicationType "Multimedia" that was application 1, whose return is the screen of the
  current audio source; the plugin's has none, so iDrive stayed on its inactive parking screen, took no focus event and
  only a controller key got it off. As "OnlineServices" (application 7, the ConnectedDrive menu) the parking screen
  saves 7 and iDrive comes back into the app by itself. Because the entry's page is the hold state 13, iDrive's return
  is the picture (`holdFocus`). Already back on the hold page (its focus before the parking assistant's off): the
  picture again. The plugin is now applicationType "CarSharing" (application 16, no menu entry; ConnectedDrive is left
  alone). That iDrive returns into application 16 the same way is not confirmed on the car.

## Display coming on

With the car unlocked, the NBT starts with its display off. CarPlay / Android Auto connects and is shown; when the
driver presses START the display comes on, the picture shows for a second, then iDrive puts its own pages in front.
CDS `driving.keyPosition` (the key / terminal state) and `hmi.display` (the display's state) are watched. Every value
goes to the plugin log ("CDS driving.keyPosition = ..."), and any change of either opens a
12 s window (`g_powerChangeMs`). In it, if our page lost the focus while the picture was the last thing the driver had
(shown or focused after their last iDrive key), the show request brings it back, at most 3 times, 2 s apart
(`TargetPoll::run`). Not confirmed on the car.

A proven slot skips the proof thread and key-off recording at startup. For an unproven attempt, when accessory
changes from 1 to 0, a detached worker commits the attempt ID to `keyoff`. Accessory 1 clears it. The loader can
forgive one strike per install or About selection using a matching `keyoff`. After two minutes the plugin records
proof for the matching attempt ID, clears the strike and resets the allowance. It removes `unproven` and `keyoff`.
Proof requires no install in progress. Under an older loader, the plugin clears the empty `unproven` at proof and writes `proven`, which that loader
looks for.

## Graphical context

`sensors.PDCStatus` can stay 1 long after reverse, also in P and while driving on, and the picture stays hidden for as
long; what is missing is a sign that iDrive's parking screen itself is gone. What iDrive reports as its current screen
goes into the plugin log on the same clock as the PDC entries, at most 5 entries a second; nothing is decided from it.
The value can hold a menu title, so the log stays on the car and the PC.

## Call screens

During calls iDrive takes the screen from Android Auto. A call that starts (connection 090 in the 100E table; nbt_knob
writes `/fs/ram3/nbt-aa-call` while it is up) with Android Auto on screen, or left less than 3 s before (the call screen
can come first), is "over Android Auto" until 6 s after it ends. Meanwhile our page losing the focus for 2.5 s without
an iDrive key is one of iDrive's call screens: one when the call is made, another about 8 s after the other party
answered, which the Checker's hold did not get back. iDrive ignores focus events while its call screen is up (whether
it takes actionEvent 785 then is not known), but a hard key gets it off.

NAV brings iDrive's navigation up first, which is not wanted. So, as after the parking assistant, nbt_knob sends MENU
(`/fs/ram3/nbt-aa-hmi-key 01`: iDrive's home screen) and the show request follows 900 ms later; at most every 3 s. An
iDrive key (the driver chose iDrive) ends it until the driver comes back to CarPlay / Android Auto (menu entry, long
BACK: then it holds again, also for a call that began in iDrive). The plugin's own MENU does not count (nbt_knob).
`communication.currentCallInfo` (CDS) is only logged (`/fs/ram3/nbt-aa-callinfo`); it does not change during a call.

The page must have been off screen for 2.5 s (`kCallMenuAfterMs`) before the MENU. After 1 s the first MENU came while
iDrive was still bringing its call screen up (about 0.8 s after the call connection); iDrive put the call screen back
over its menu and only the retry 3 s later worked.

## PHONE and TEL

The phone button during a call, only over CarPlay (nbt_knob: `/fs/ram3/nbt-aa-phone-back`): iDrive, without a phone of
its own, opens its Bluetooth connections page. 1.2 s later, if our page has lost the focus: MENU, then the show
request, as for the call screens.

TEL on the controller ("TEL to CarPlay when BT off") in the CarPlay-only call mode: nbt_carplay asks the iPhone for its
Phone app, and iDrive jumps to its Telephone menu (the key cannot be blocked). PHONE without a call there (the
cluster's phone list, nbt_knob): "5" with CarPlay in front, iDrive's jump taken off the same way.

- CarPlay hidden ("3" from nbt_knob): CarPlay goes to the front after the jump (MENU, then the show request, as for
  "1").
- CarPlay in front ("5"): BACK as soon as our page loses the focus (iDrive's history goes straight back to CarPlay);
  when it is not back 1.5 s later: MENU and the show request. Given up 3.5 s after the press.

The last PHONE / TEL press with CarPlay in front ("5") counts for 3 s: a call starting within that time started in
CarPlay, even while iDrive's jump has the screen. Otherwise a call dialled with PHONE from the cluster's list during
the jump is taken as started in iDrive, and BACK goes "back to iDrive" after it.

## Call screen state

The screen around the iPhone's calls in the CarPlay-only call mode is one state per call, because separate hooks, each
added for one case, clash with each other and with iDrive's own reactions and the result depends on timing. It is
decided once at the call's start by where the driver was (`originCp`: CarPlay on screen, or iDrive).

- During the call the call screen is CarPlay's (nbt_carplay brings it to the front at the ring). When our page loses
  the focus without an iDrive key of the driver's: BACK if a PHONE press caused it (iDrive's jump to its Telephone
  menu or Bluetooth page; BACK keeps iDrive's history as it was), the show request otherwise. An iDrive key of the
  driver's (`g_driverLeftMs`, the leave flag) is their choice: nothing more for this call except taking a PHONE jump
  off again (BACK 1.2 s after the press, CarPlay not in front).
- After the call (no `/fs/ram3/nbt-aa-phonecall` for 1 s). Started in CarPlay: CarPlay stays (iDrive takes the screen
  when our 090 ends: the show request, for 4 s). Started in iDrive: back to that screen, iDrive's own return left
  alone; 1.2 s after the end, if a PHONE press hung up (its jump page is on top), BACK; then, if CarPlay is still in
  front, BACK once more. If the driver chose a screen: nothing.

Every step is logged ("call screen: ..."). For BACK from our page the hold state's full screen keeps BACK from iDrive,
so the normal view is set first and the key sent 300 ms later. There is no 4 s focus grab of the show request during a
call: its Checker would take the focus back on its own and put the jump page into iDrive's history.
CAR-INPUT(phone-key-jump).

## Trip computer box

nbt_decoder draws a box over Android Auto instead of iDrive's split screen. The CDS properties are read as BMW's apps
read them (names from BimmerGestalt's IDriveConnectKit, all in HmiMain3D's CDS table). Sample values:

- `driving.averageConsumption` `{"averageConsumption":{"averageConsumption1":6.7,"averageConsumption2":7.4,"unit":1}}`
  (2 is the trip computer's); `driving.averageSpeed` the same with `averageSpeed1` / `averageSpeed2`
- `sensors.fuel` `{"fuel":{"range":833,"reserve":0,"tanklevel":52}}`
- `sensors.temperatureExterior` `{"temperatureExterior":11.5}`
- `engine.temperature` `{"temperature":{"engine":80,"oil":73}}`
- `engine.consumption` `{"consumption":0}`

All latest values go to `/fs/ram3/nbt-aa-trip`, one line "name json" each, rewritten on every change (RAM); only the
first value of each property goes to the plugin log. Trip start, duration and distance are not in CDS: nbt_knob reads
them from the cluster (`/fs/ram3/nbt-aa-tripkombi`). `engine.consumption` is a counter (it rises at idle and wraps at
65536), not a rate: nbt_decoder turns it into L/h, and with `driving.speedActual` into L/100 km.

## Gauge actions

iDrive's gauge (as seen in the emulator): a press starts the change (its bar turns into steps), the controller moves
the value, a second press ends it and only then sends the raAction. BACK ends it too: the action with the value, then
the page goes back. The action's parcel holds the action's id (uint16) and the gauge's value (int32, in the gauge's
unit), big-endian as `bmw::Parcel` writes them, for example `03 a3 00 00 00 09` for action 931 and +9 dB. The value is
the last 4 bytes.

`CAbstractGauge::onModelChanged` refreshes both the gauge bar (raGaugeModel) and the label (textModel) whenever either
model changes, so the raGaugeModel is updated first; updating the textModel first snaps the bar back to 0.

## Show request retry

A show request's event is checked about 1.1 s later (`TargetPoll`) and, when it was not taken, sent once more instead
of hiding after the Verifier's 5 s. The retry itself gets no retry: retrying the retry sent an event every 1.26 s. The
retry was made for focus events, of which iDrive ignored every second one; it stays with the action event as
insurance, and the log shows whether it is ever needed.

## Redirected keys

nbt_knob redirects MEDIA, TEL and NAV to CarPlay / Android Auto ("Redirect these buttons to CarPlay / Android Auto").
Such a key made iDrive jump to its own screen. Our page losing the focus within 3 s of the key (the age of
`kRedirect`) is that jump: BACK at once (nbt_knob sends it within 20 ms; iDrive's history goes straight back to our page
and keeps no trace of its own screen), checked 1 s later (`RedirectCheck`: the action event if the page is still not
back).

## Back on the page during a call

When the driver comes back to CarPlay / Android Auto during a call in their own way (the menu entry or a long BACK),
after an iDrive key had ended it for this call or for a call that began in iDrive, iDrive's call screens are sent back
again from then on, as for a call that began over CarPlay / Android Auto.

## Decoder mode at boot

When the picture is shown before about 34 to 40 s of uptime, nbt_decoder's window stalls for good (`apps/android-auto-and-carplay/docs/DECODER.md`,
Boot). Only nbt_knob's "start at boot" waited; NAV at 33.5 s brought the picture up at 34.6 s and iDrive's own screen
stayed. So every show request waits until `decoder.showdelay` (default 40) s of uptime: the request file stays and is
taken by the first poll after that.

## NAV after a show request

iDrive opens its navigation about 1.3 s after the NAV key, after the show request has already brought Android Auto back,
and so takes the screen again; with Android Auto already on screen (NAV pressed in Android Auto) it always did. For 4 s
the Checker takes the focus back once more. This is not done during an iPhone call in the CarPlay-only call mode: the
call screen's state does that (`CallScreen`).

## Restart system

Page 33 asks ("Reboot head unit now?", grey as page 44's question), Yes leads to the inert page 34, No back to page 42.
When page 34 gets the focus, `nbt_reset` from the package sends UDS `11 01` (hardReset) to the head unit's own
diagnostic server (127.0.0.1:6801, `apps/android-auto-and-carplay/runtime/reset/hsfz.h`), the same request as Tool32's `STEUERGERAETE_RESET`. No HMI
process is touched. `nbt_reset` runs through `/bin/sh`, which writes its exit code to `/fs/ram3/nbt-reboot.rc`; a
Runnable on the HMI thread polls that file every 500 ms for 20 s. Its output is in `/fs/ram3/nbt-reboot.log`. Page 34
says why nothing happens: a guard's reason, or nbt_reset's result.

The HMI may restore the last page after a reboot, which must never restart the head unit again, so there are guards:

- nothing within the first 30 s after boot (a mistake would be a reboot loop)
- only when page 33 got the focus less than 2 minutes before (the driver opened it and pushed the button)
- at most one start per 30 s (lifted again when the attempt failed)

The program runs with the HMI's own environment: its `LD_LIBRARY_PATH` finds `libsocket.so.3`; with `PATH` only, the
loader fails with "Could not load library libsocket.so.3".

## Online Entertainment takeover

The plugin takes over BMW's Online Entertainment row in Multimedia (command id 4, audio source f3) so that it becomes
"CarPlay / Android Auto" (translated through text id `kTxtTitleAny` = 1). It opens the hold state (remote id 13, global
HmiId resolved dynamically from `CRemoteApplicationIds`), keeps native command id 4 so `updateSelectionMark` ticks it
when f3 is active, and handles MEDIA presses through the replaced `CMultimediaOEService::requestBestState`. It works
identically whether OE is provisioned or not. No BMW binary is modified on disk; only vtable pointers in writable heap
objects are swapped to replacement vtables in the plugin's `.data` section. All addresses and offsets are resolved at
run time by name strings and Itanium C++ ABI RTTI (no hardcoded build addresses).

### Checkmark of the Multimedia row

The checkmark of Multimedia's table model Q is synced on HmiMain3D's own `tHMI_Main` thread whenever
`CDevConnectionMaster` notifies `CMultimediaActivitySelection` (`IDevConnectionMasterListener::onAudioSourceConnected`
and `onAudioSourceDisconnected`).

- HmiMain3D's own `updateSelectionMark()` skips `Q->setRowSelected()` whenever Multimedia's `lastMainState` is a media
  source (for example Music collection), relying on `mainStateChanged()`, which never sees our app 16 (CarSharing) hold
  page.
- Running on `tHMI_Main` on actual audio-source changes has no polling lag and never races with `mainStateChanged()`
  when Music collection is clicked before MOST leaves F3. It ticks CarPlay / Android Auto (cmdId 4) only while F3 is
  active, and always ticks Music collection, CD/DVD or External devices again when the audio switches back to them, so
  BACK shows them ticked.

### Parking and other macro apps

`CHmiApplicationManager::activateMacroApplication(int macroApp, bool open)` (slot 6) is hooked so that, when the hold
page (CarPlay / Android Auto) was on screen when PDC, SideView or NightVision opened, closing it always returns directly
to the hold page whatever audio source is active. All other screens keep the stock BMW behaviour.

On close (`open == false`), `CMacroKeysController` already verifies that PDC is active (`curApp == 10` or state
0x8cab) before it calls `activateMacroApplication`, and `curApp` is not always 10 when state 0x8cab is active, so the
close is not gated on `inMacro`.

The live `CHmiApplicationManager` is a Meyers singleton in `.bss`, initialized by `movl $vt, addr` (`c7 05 addr vt`);
the hook finds it that way. It must be called under `g_oeMu` and the SIGSEGV guard.

### MEDIA on the hold page

Pressing MEDIA while already on the hold page invokes `requestBestState(..., force=1)` because HmiMain3D sees f3 as the
active audio source. Opening the hold id again would leave the TerminalUI screen up while nbt_knob has hidden the
picture, so the hook leaves full screen and sends BACK in iDrive to return to Multimedia. It ignores non-MEDIA row
clicks (force=0, which HmiMain3D can fire twice about 5 ms apart), focus transitions that happened less than 600 ms
before (for example the PDC return) and MEDIA presses redirected to the phone (a fresh `kRedirect`).

Otherwise it navigates through `IHmiStateManager`, as `CEntertainmentOEServiceAbstract::requestBestState` does:
`sm = (self + ctxOff)->vt[4](10)`, then `force ? sm->vt[13](holdId) : sm->vt[11](holdId, requestFocus)`.

### Vtable slots used

- Button `btn`: `vt[23]` (+92) is `getApplication()`, `vt[24]` (+96) is `getResourceProvider()`. Application `app`:
  `vt[30]` (+120) is `getRemoteApplication()`. Resource provider `prov`: `vt[7]` (+28) is `getTextHandle(textId, 1)`.
- `CRemoteApplicationIds` is at `*(appDesc + 152)`; its `+128` binary search tree (`THmiMap<uint32_t, uint32_t>`) maps
  the remote id to the global HmiId.
- Model Q: `vt[8]` (+32) is `getIndexForCommandID(Q, cmdId)`, `vt[17]` (+68) is `getColCount(Q)`, `vt[3]` (+12) is
  `getValue`.
- RTTI: the mangled name string leads to the `type_info` (+4 == nameAddr), which leads to the primary vtable (-4 ==
  typeInfo, -8 == 0).

