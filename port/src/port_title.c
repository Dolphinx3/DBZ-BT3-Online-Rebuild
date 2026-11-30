#include "port_title.h"

extern int Port_Setting(const char *name, int def);
extern void Port_SettingSave(const char *name, int value);
extern void Port_SettingsWrite(void);

/* Packed atomic snapshot:
   bit0 active, bits1..2 state, bit3 cursor, bits4..5 itemCount, bit6 fading, bit7 scene3dReady, bits8..11 activeChara */
static int sTitlePacked = 0;

static int sEnabled  = -1;
static int sMode3D   = -1;
static int sCharaIdx = -1;
static int sKeyMode  = -1;
static int sKeyTol   = -1;
static int sGrid     = -1;
static int sFps      = -1;
static int sScale    = -1;
static int sOffX     = -999;
static int sOffY     = -999;
static int sFlipX    = -1;

void PortTitle_Sync(int active, int state, int cursor, int itemCount, int fading, int scene3dReady, int activeChara) {
    int p = (active ? 1 : 0) |
            ((state & 3) << 1) |
            ((cursor ? 1 : 0) << 3) |
            ((itemCount & 3) << 4) |
            ((fading ? 1 : 0) << 6) |
            ((scene3dReady ? 1 : 0) << 7) |
            ((activeChara & 15) << 8);
    __atomic_store_n(&sTitlePacked, p, __ATOMIC_RELEASE);
}

void PortTitle_Read(PortTitleState *out) {
    int p = __atomic_load_n(&sTitlePacked, __ATOMIC_ACQUIRE);
    out->active       = (p & 1) != 0;
    out->state        = (p >> 1) & 3;
    out->cursor       = (p >> 3) & 1;
    out->itemCount    = (p >> 4) & 3;
    out->fading       = (p >> 6) & 1;
    out->scene3dReady = (p >> 7) & 1;
    out->activeChara  = (p >> 8) & 15;
}

static int clamp_i(int v, int lo, int hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

int PortTitle_GetEnabled(void) {
    int v = __atomic_load_n(&sEnabled, __ATOMIC_ACQUIRE);
    if (v < 0) {
        v = Port_Setting("title_gt_on", 1) != 0 ? 1 : 0;
        __atomic_store_n(&sEnabled, v, __ATOMIC_RELEASE);
    }
    return v;
}
void PortTitle_SetEnabled(int on) {
    int v = on ? 1 : 0;
    __atomic_store_n(&sEnabled, v, __ATOMIC_RELEASE);
    Port_SettingSave("title_gt_on", v);
    Port_SettingsWrite();
}

int PortTitle_GetMode3D(void) {
    int v = __atomic_load_n(&sMode3D, __ATOMIC_ACQUIRE);
    if (v < 0) {
        v = Port_Setting("title_gt_3d", 1) != 0 ? 1 : 0;
        __atomic_store_n(&sMode3D, v, __ATOMIC_RELEASE);
    }
    return v;
}
void PortTitle_SetMode3D(int on) {
    int v = on ? 1 : 0;
    __atomic_store_n(&sMode3D, v, __ATOMIC_RELEASE);
    Port_SettingSave("title_gt_3d", v);
    Port_SettingsWrite();
}

int PortTitle_GetCharaIdx(void) {
    int v = __atomic_load_n(&sCharaIdx, __ATOMIC_ACQUIRE);
    if (v < 0) {
        v = clamp_i(Port_Setting("title_gt_chara", 0), 0, 8);
        __atomic_store_n(&sCharaIdx, v, __ATOMIC_RELEASE);
    }
    return v;
}
void PortTitle_SetCharaIdx(int idx) {
    int v = clamp_i(idx, 0, 8);
    __atomic_store_n(&sCharaIdx, v, __ATOMIC_RELEASE);
    Port_SettingSave("title_gt_chara", v);
    Port_SettingsWrite();
}

int PortTitle_GetKeyMode(void) {
    int v = __atomic_load_n(&sKeyMode, __ATOMIC_ACQUIRE);
    if (v < 0) {
        v = clamp_i(Port_Setting("title_key_mode", 0), 0, 2);
        __atomic_store_n(&sKeyMode, v, __ATOMIC_RELEASE);
    }
    return v;
}
void PortTitle_SetKeyMode(int mode) {
    int v = clamp_i(mode, 0, 2);
    __atomic_store_n(&sKeyMode, v, __ATOMIC_RELEASE);
    Port_SettingSave("title_key_mode", v);
    Port_SettingsWrite();
}

int PortTitle_GetKeyTol(void) {
    int v = __atomic_load_n(&sKeyTol, __ATOMIC_ACQUIRE);
    if (v < 0) {
        v = clamp_i(Port_Setting("title_key_tol", 48), 10, 110);
        __atomic_store_n(&sKeyTol, v, __ATOMIC_RELEASE);
    }
    return v;
}
void PortTitle_SetKeyTol(int tol) {
    int v = clamp_i(tol, 10, 110);
    __atomic_store_n(&sKeyTol, v, __ATOMIC_RELEASE);
    Port_SettingSave("title_key_tol", v);
    Port_SettingsWrite();
}

int PortTitle_GetGrid(void) {
    int v = __atomic_load_n(&sGrid, __ATOMIC_ACQUIRE);
    if (v < 0) {
        v = clamp_i(Port_Setting("title_grid", 0), 0, 3);
        __atomic_store_n(&sGrid, v, __ATOMIC_RELEASE);
    }
    return v;
}
void PortTitle_SetGrid(int grid) {
    int v = clamp_i(grid, 0, 3);
    __atomic_store_n(&sGrid, v, __ATOMIC_RELEASE);
    Port_SettingSave("title_grid", v);
    Port_SettingsWrite();
}

int PortTitle_GetFps(void) {
    int v = __atomic_load_n(&sFps, __ATOMIC_ACQUIRE);
    if (v < 0) {
        v = clamp_i(Port_Setting("title_fps", 12), 1, 30);
        __atomic_store_n(&sFps, v, __ATOMIC_RELEASE);
    }
    return v;
}
void PortTitle_SetFps(int fps) {
    int v = clamp_i(fps, 1, 30);
    __atomic_store_n(&sFps, v, __ATOMIC_RELEASE);
    Port_SettingSave("title_fps", v);
    Port_SettingsWrite();
}

int PortTitle_GetScale(void) {
    int v = __atomic_load_n(&sScale, __ATOMIC_ACQUIRE);
    if (v < 0) {
        v = clamp_i(Port_Setting("title_scale", 134), 30, 220);
        __atomic_store_n(&sScale, v, __ATOMIC_RELEASE);
    }
    return v;
}
void PortTitle_SetScale(int scale) {
    int v = clamp_i(scale, 30, 220);
    __atomic_store_n(&sScale, v, __ATOMIC_RELEASE);
    Port_SettingSave("title_scale", v);
    Port_SettingsWrite();
}

int PortTitle_GetOffX(void) {
    int v = __atomic_load_n(&sOffX, __ATOMIC_ACQUIRE);
    if (v == -999) {
        v = clamp_i(Port_Setting("title_off_x", 7), -45, 45);
        __atomic_store_n(&sOffX, v, __ATOMIC_RELEASE);
    }
    return v;
}
void PortTitle_SetOffX(int offX) {
    int v = clamp_i(offX, -45, 45);
    __atomic_store_n(&sOffX, v, __ATOMIC_RELEASE);
    Port_SettingSave("title_off_x", v);
    Port_SettingsWrite();
}

int PortTitle_GetOffY(void) {
    int v = __atomic_load_n(&sOffY, __ATOMIC_ACQUIRE);
    if (v == -999) {
        v = clamp_i(Port_Setting("title_off_y", 35), -35, 35);
        __atomic_store_n(&sOffY, v, __ATOMIC_RELEASE);
    }
    return v;
}
void PortTitle_SetOffY(int offY) {
    int v = clamp_i(offY, -35, 35);
    __atomic_store_n(&sOffY, v, __ATOMIC_RELEASE);
    Port_SettingSave("title_off_y", v);
    Port_SettingsWrite();
}

int PortTitle_GetFlipX(void) {
    int v = __atomic_load_n(&sFlipX, __ATOMIC_ACQUIRE);
    if (v < 0) {
        v = Port_Setting("title_flip_x", 1) != 0 ? 1 : 0;
        __atomic_store_n(&sFlipX, v, __ATOMIC_RELEASE);
    }
    return v;
}
void PortTitle_SetFlipX(int flip) {
    int v = flip ? 1 : 0;
    __atomic_store_n(&sFlipX, v, __ATOMIC_RELEASE);
    Port_SettingSave("title_flip_x", v);
    Port_SettingsWrite();
}
