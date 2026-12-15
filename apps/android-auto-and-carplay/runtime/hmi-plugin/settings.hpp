// the settings pages' flag files, checkboxes, selection rows and gauges
#ifndef HMI_PLUGIN_SETTINGS_HPP
#define HMI_PLUGIN_SETTINGS_HPP
#include "apps/android-auto-and-carplay/runtime/hmi-plugin/hidden.hpp"
#include "apps/android-auto-and-carplay/runtime/hmi-plugin/slot.hpp"
#include <stddef.h>
#include "apps/android-auto-and-carplay/core/contract/ram3_audio.h"
#include "apps/android-auto-and-carplay/core/contract/ram3_screen.h"
namespace hmi_plugin {
const unsigned kSettingsState=40, kAdvancedState=42, kResetState=44;
const unsigned kListenButton=828, kPropEnabled=1, kPropVisible=3;
const unsigned kFavFirstButton=845;   // greyed out while Bluetooth is kept
// OPTION opens iDrive's own option panel (the hold state's optionComponents, XML) with Settings (829 to page 40);
// a focus event to page 40 on OPTION is ignored, iDrive's OPTION takes the focus
enum AA_HIDDEN Flag { kFlagGate, kFlagSplit, kFlagBackOff, kFlagPanelAuto, kFlagLarge, kFlagSw, kFlag30, kFlagFps,
            kFlagNoVolume, kFlagDebug, kFlagRestoreSource, kFlagAltOverlay, kFlagRounded, kFlagBtOn, kFlagTelCp,
            kFlagFavFirst, kFlagNavPhone, kFlagBmwFav8, kFlagResumeOff, kFlagVoiceOff, kFlagMediaPhone,
            kFlagSessionLogs, kFlagResumeBackOff, kFlagPromptsMute, kFlagAudioResample, kFlags };
const char* const kFlagFile[kFlags]={"gate-on","split800","hold-back-off","panel-at-start",
                                     "decoder.panelsize","decoder.sw",
                                     "decoder.30fps","decoder.showfps","decoder.novolume","decoder.debuginteraction",
                                     "restore-source-off","decoder.altoverlay","carplay.rounded","maintain-bt-on",
                                     "tel-to-carplay","favourites-first","nav-to-phone","bmw-to-fav8","resume-off",
                                     "voice-off","media-to-phone","session-logs","resume-back-off",
                                     "prompts-mute","audio-resample"};
// old setting files that "Reset values" also removes (README.md, Old setting files)
const char* const kOldFlags[]={"anamorph","center800","classic","decoder.hw","start-at-boot.off","nav-off",
                               "maintain-bt-off",
                               "call-to-carplay","decoder.panelpage2","carplay.480"};
// a checkbox: its action, raBoolModel, flag, and whether ticked means the flag is there (else: absent)
struct AA_HIDDEN Box { unsigned action,model; Flag flag; bool tickedWhenSet; };
const Box kBoxes[]={{702,790,kFlagGate,false},{711,792,kFlagSplit,false},{712,793,kFlagBackOff,false},
                    {713,794,kFlagPanelAuto,true},{714,795,kFlagLarge,true},{721,796,kFlagSw,true},
                    {722,797,kFlag30,true},{723,798,kFlagFps,true},{724,799,kFlagNoVolume,false},
                    {725,789,kFlagDebug,true},{733,786,kFlagRestoreSource,false},
                    {736,788,kFlagRounded,true},{737,780,kFlagBtOn,true},{738,781,kFlagTelCp,true},
                    {739,782,kFlagFavFirst,true},{740,783,kFlagNavPhone,true},{741,784,kFlagBmwFav8,true},
                    {903,904,kFlagResumeOff,false},{906,907,kFlagVoiceOff,false},{996,997,kFlagMediaPhone,true},
                    {1092,1093,kFlagSessionLogs,true},{1108,1109,kFlagResumeBackOff,false},
                    {1115,1116,kFlagPromptsMute,true},{1118,1119,kFlagAudioResample,false}};
const int kBoxCount=sizeof(kBoxes)/sizeof(kBoxes[0]);
// a selection row of Advanced and its page of radiobuttons (README.md, Selection pages)
struct AA_HIDDEN Choice { const char* file; const char* name; int n, def;
                unsigned firstAction, firstModel, rowModel, firstText; const char* const* values; };
const char* const kOpenValues[]={"never","startup","always"};   // nbt_knob (openMode)
const char* const kGainValues[]={"-24","-21","-18","-15","-12","-9","-6","-3","0","3","6","9","12","15","18",
                                 "21","24"}; // dB
const char* const kSideValues[]={"auto","left","right"};   // native_service (drive_side)
const char* const kSchemeValues[]={"auto","day","night"};   // patch 57: night mode
const char* const kOverlayValues[]={"right","left"};   // nbt_decoder: the trip box
const char* const kAudioSourceValues[]={"f3","f6"};
const Choice kChoices[]={{"open-on-connect","Open when connected",3,1,917,920,912,81,kOpenValues},
                         {"drive-side","Driver side",3,0,968,971,963,93,kSideValues},
                         {"color-scheme","Color scheme",3,0,981,984,976,96,kSchemeValues},
                         {"decoder.altoverlay","Trip / Vehicle overlay",2,0,1018,1020,1013,140,kOverlayValues},
                         {"audio-source","Audio source",2,0,1153,1148,1144,192,kAudioSourceValues}};
const int kChoiceCount=sizeof(kChoices)/sizeof(kChoices[0]);
const int kChoiceSlots=3+3+3+2+2;
// audio gain gauge (component 930) in place of a row and its selection page 47 (README.md, Audio gain)
const Choice kGain={"audio-gain","Audio gain",17,8,0,0,932,175,kGainValues};
const unsigned kGainAction=931, kGainChangeAction=1111, kGainModel=933;
const int kGainMin=-24, kGainStep=3;
const char* const kGainLive=RAM3_GAIN;
// Android Auto DPI gauge (component 1104), like Audio gain's (README.md, Android Auto DPI)
const char* const kDpiValues[]={"100","110","120","130","140","150","160","170","180","190","200"};
const Choice kDpi={"interface-dpi","Android Auto DPI",11,5,0,0,1106,164,kDpiValues};   // def: dpiChoice()
const unsigned kDpiAction=1105, kDpiModel=1107;
const int kDpiMin=100, kDpiStep=10;
const char* const kDpiBoot=RAM3_DPI_BOOT;
const char* const kReconnectFile=RAM3_RECONNECT;   // native_service: end the session, connect again
const unsigned kListenAction=703, kListenModel=791, kResetYes=731, kResetNo=732, kRebootNo=734;
AA_HIDDEN void pkgPath(const char* name,char* out,size_t size);
AA_HIDDEN bool flagSet(Flag f);
AA_HIDDEN void flagWrite(Flag f,bool on);
AA_HIDDEN int gaugeStep(int v,int min,int step,int n);
AA_HIDDEN Choice dpiChoice();
AA_HIDDEN int choiceGet(const Choice& c);
AA_HIDDEN void choiceSet(const Choice& c,int i);
AA_HIDDEN void writeGainLive(int i);
}
#endif

