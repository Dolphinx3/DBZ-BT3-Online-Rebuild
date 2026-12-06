/*
 * PC-only Sparking! ZERO Ki Charge Barrier & Aura settings and thread-safe descriptor ring.
 * Lives in port/src/ (outside PORT_STATE) so rollback snapshots and online checksums are untouched.
 */
#include "port_ki_fx.h"
#include <string.h>

extern int  Port_Setting(const char *name, int def);
extern void Port_SettingSave(const char *name, int value);
extern void Port_SettingsWrite(void);

static int sEnabled   = -1;
static int sIntensity = -1;
static int sDistort   = -1;
static int sLightning = -1;
static int sScale     = -1;

static int sTailFrames[16]; /* 8 fighter slots x 2 split-screen camera views */
static PortKiDesc sRing[PORT_KI_RING_SIZE];
static unsigned   sRingHead = 0;

static int clamp_i(int v, int lo, int hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

int PortKiFx_GetEnabled(void) {
    int v = __atomic_load_n(&sEnabled, __ATOMIC_ACQUIRE);
    if (v < 0) {
        v = Port_Setting("sparking_ki_on", 1) != 0 ? 1 : 0;
        __atomic_store_n(&sEnabled, v, __ATOMIC_RELEASE);
    }
    return v;
}

void PortKiFx_SetEnabled(int on) {
    int v = on ? 1 : 0;
    __atomic_store_n(&sEnabled, v, __ATOMIC_RELEASE);
    Port_SettingSave("sparking_ki_on", v);
    Port_SettingsWrite();
}

int PortKiFx_GetIntensity(void) {
    int v = __atomic_load_n(&sIntensity, __ATOMIC_ACQUIRE);
    if (v < 0) {
        v = clamp_i(Port_Setting("sparking_ki_intensity", 115), 50, 200);
        __atomic_store_n(&sIntensity, v, __ATOMIC_RELEASE);
    }
    return v;
}

void PortKiFx_SetIntensity(int pct) {
    int v = clamp_i(pct, 50, 200);
    __atomic_store_n(&sIntensity, v, __ATOMIC_RELEASE);
    Port_SettingSave("sparking_ki_intensity", v);
    Port_SettingsWrite();
}

int PortKiFx_GetDistort(void) {
    int v = __atomic_load_n(&sDistort, __ATOMIC_ACQUIRE);
    if (v < 0) {
        v = Port_Setting("sparking_ki_distort", 1) != 0 ? 1 : 0;
        __atomic_store_n(&sDistort, v, __ATOMIC_RELEASE);
    }
    return v;
}

void PortKiFx_SetDistort(int on) {
    int v = on ? 1 : 0;
    __atomic_store_n(&sDistort, v, __ATOMIC_RELEASE);
    Port_SettingSave("sparking_ki_distort", v);
    Port_SettingsWrite();
}

int PortKiFx_GetLightning(void) {
    int v = __atomic_load_n(&sLightning, __ATOMIC_ACQUIRE);
    if (v < 0) {
        v = clamp_i(Port_Setting("sparking_ki_lightning", 120), 0, 200);
        __atomic_store_n(&sLightning, v, __ATOMIC_RELEASE);
    }
    return v;
}

void PortKiFx_SetLightning(int pct) {
    int v = clamp_i(pct, 0, 200);
    __atomic_store_n(&sLightning, v, __ATOMIC_RELEASE);
    Port_SettingSave("sparking_ki_lightning", v);
    Port_SettingsWrite();
}

int PortKiFx_GetScale(void) {
    int v = __atomic_load_n(&sScale, __ATOMIC_ACQUIRE);
    if (v < 0) {
        v = clamp_i(Port_Setting("sparking_ki_scale", 200), 50, 300);
        __atomic_store_n(&sScale, v, __ATOMIC_RELEASE);
    }
    return v;
}

void PortKiFx_SetScale(int pct) {
    int v = clamp_i(pct, 50, 300);
    __atomic_store_n(&sScale, v, __ATOMIC_RELEASE);
    Port_SettingSave("sparking_ki_scale", v);
    Port_SettingsWrite();
}

int PortKiFx_StepTail(int objId, int viewId, int activeNow) {
    int slot = (objId & 7) | ((viewId & 1) << 3);
    if (activeNow) {
        sTailFrames[slot] = 14; /* ~0.46s smooth exponential dissipation after releasing Ki charge */
        return 0;
    }
    if (sTailFrames[slot] > 0) {
        sTailFrames[slot]--;
        return 1;
    }
    return 0;
}

int PortKiFx_PushDesc(const PortKiDesc *desc) {
    unsigned idx = __atomic_fetch_add(&sRingHead, 1u, __ATOMIC_RELAXED) & (PORT_KI_RING_SIZE - 1u);
    memcpy(&sRing[idx], desc, sizeof(PortKiDesc));
    __atomic_thread_fence(__ATOMIC_RELEASE);
    return (int)idx;
}

void PortKiFx_ReadDesc(int slot, PortKiDesc *out) {
    unsigned idx = (unsigned)slot & (PORT_KI_RING_SIZE - 1u);
    __atomic_thread_fence(__ATOMIC_ACQUIRE);
    memcpy(out, &sRing[idx], sizeof(PortKiDesc));
}
