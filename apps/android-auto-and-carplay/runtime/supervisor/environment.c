/* the environment of oneplus_native and the NBT-AAD core */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#include "apps/android-auto-and-carplay/runtime/supervisor/environment.h"
#include "apps/android-auto-and-carplay/core/supervisor/car_config.h"
#include "apps/android-auto-and-carplay/core/supervisor/child.h"
#include "apps/android-auto-and-carplay/core/supervisor/runtime.h"
#include "apps/android-auto-and-carplay/runtime/supervisor/words.h"

/* peer.pin ("sha256:" and 64 hex digits) pins the phone's certificate in place of the chain to ca.pem */
static void peer_pin(void)
{
    FILE* f = fopen("peer.pin", "r");
    char pin[80];
    if (f) {
        if (fgets(pin, sizeof(pin), f)) {
            size_t n = cut_line_end(pin);
            if (n == 71 && !strncmp(pin, "sha256:", 7)) /* "sha256:" + 64 hex digits */
                setenv("NBT_AA_TLS_PEER", pin, 1);
        }
        fclose(f);
    }
}

/* the library path of the children and the TLS files of the Android Auto session (see README.md, TLS trust) */
void tls_environment(void)
{
    setenv("LD_LIBRARY_PATH", CINEMO_LIBRARY_PATH, 1);
    setenv("NBT_AA_TLS_CERT", RUNTIME_DIR "/cert.pem", 1);
    setenv("NBT_AA_TLS_KEY", RUNTIME_DIR "/key.pem", 1);
    setenv("NBT_AA_TLS_CA", RUNTIME_DIR "/ca.pem", 1);
    /* any phone: its certificate must chain to ca.pem (Google Automotive Link root); peer.pin pins one certificate
     * instead */
    setenv("NBT_AA_TLS_PEER", "chain", 1);
    peer_pin();
}

/* the capture files, the identity the head unit reports to the phone, the picture's insets, side and DPI */
void phone_environment(void)
{
    setenv("NBT_AA_CAPTURE_PREFIX", RUNTIME_DIR "/session", 1);
    setenv("NBT_AA_LIVE_FIFO", RUNTIME_DIR "/annexb.fifo", 1);
    /* identity the head unit reports to the phone in the service discovery response */
    setenv("NBT_SDR_IDENTITY", "1", 1);
    setenv("NBT_CAR_MAKE", "BMW", 1);
    setenv("NBT_CAR_MODEL", "F07", 1);
    /* phone canvas 800x480 (NBT_VID_RES=1 in capture): insets 0,180,0,0 leave 800x300, the 8:3 shape of the display;
     * not overwritten when the caller sets it (see README.md, Picture modes) */
    setenv("NBT_VID_INSETS", "0,180,0,0", 0);
    /* pad each H.264 access unit to 8 KB with a filler NAL so the decoder's byte buffers fill quickly (input lag) */
    setenv("NBT_AA_PAD", "8192", 0);
    setenv("NBT_CAR_YEAR", "2014", 1);
    setenv("NBT_HU_MODEL", "HU_NBT", 1);
    g_side_env = side_word(getenv("NBT_DRIVE_SIDE"));
    drive_side();
    snprintf(g_dpi_env, sizeof(g_dpi_env), "%s", getenv("NBT_VID_DPI") ? getenv("NBT_VID_DPI") : "");
}

/* the sound channels of the Android Auto session and its receive timeout */
void audio_environment(void)
{
    char source[8] = "f3";
    FILE *setting = fopen("/var/opt/hmi/data/rw/NbtAndroidAutoRT/audio-source", "r");
    if (setting) {
        char value[8] = {0};
        if (fgets(value, sizeof(value), setting) && !strncmp(value, "f6", 2) &&
            (value[2] == '\n' || value[2] == '\r' || value[2] == '\0'))
            strcpy(source, "f6");
        fclose(setting);
    }
    /* Android Auto sound: media channel 9 goes to io-amp input_multich_0, main source f3 (Online Entertainment 1);
     * the file media-jack restores the cable setup (see README.md, Audio) */
    if (access("media-jack", F_OK) != 0) {
        setenv("NBT_SDR_DROP", "2,4", 1); /* services not offered to the phone (see NBT-AAD sdr_builder) */
        setenv("NBT_AA_MEDIA_OUT", !strcmp(source, "f6") ? "input_stereo_1" : "input_multich_0", 1);
        /* keep channel 8 a GUIDANCE sink: the NBT-AAD SDR builder retypes it to SYSTEM_AUDIO in its Bluetooth audio
         * mode, and without Bluetooth audio the phone then spoke navigation prompts on its own speaker */
        setenv("NBT_GUIDANCE_BT", "0", 1);
        /* prompts while another source plays: input_stereo_3 over connection b8 (nbt_knob builds it); file prompts-off
         * = only on Android Auto's own source */
        if (access("prompts-off", F_OK) != 0) setenv("NBT_AA_PROMPT_OUT", "input_stereo_3", 0);
        else { unsetenv("NBT_AA_PROMPT_OUT"); setenv("NBT_PROMPT_CONN", "0", 1); }
        setenv("NBT_AUX_SOURCE", source, 1);
        setenv("NBT_AUX_OPENS_AA", !strcmp(source, "f6") ? "0" : "1", 1);
    } else {
        setenv("NBT_SDR_DROP", "2,4,9", 1);
        unsetenv("NBT_AA_MEDIA_OUT");
        unsetenv("NBT_AA_PROMPT_OUT");
    }
    /* 15 s of silence before the session counts as dead: the phone pings every second, yet gaps of 5 s ended
     * sessions while its USB link stayed up */
    setenv("NBT_RX_TIMEOUT_S", "15", 1);
}

