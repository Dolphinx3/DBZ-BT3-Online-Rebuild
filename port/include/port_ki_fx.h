/*
 * PC-only Sparking! ZERO Ki Charge Barrier & Aura settings and thread-safe descriptor ring.
 * Excluded from PORT_STATE (rollback/netplay snapshots) — 100% presentation-only.
 * ABI rule: no float parameters by value (port/src is -msoft-float, port/src/gs is SSE).
 */
#ifndef PORT_KI_FX_H
#define PORT_KI_FX_H

#ifdef __cplusplus
extern "C" {
#endif

#define PORT_KI_RING_SIZE 64
#define PORT_FX_SPARKING_KI_MASK 0x8000

typedef struct PortKiDesc {
    int   objId;                  /* fighter slot 0..7 for per-fighter exponential ignition */
    int   isCharging;             /* 1 = actively charging / bursting, 0 = smooth release tail */
    int   isBurst;                /* 1 = MAX Power / Sparking! burst */
    int   auraType;               /* BT3 aura->type (0..10) */
    float scrCenterX, scrCenterY; /* raw GS pixels (scr.x / 16.0f, before XYOFFSET subtraction) */
    float scrFeetX, scrFeetY;
    float scrHeadX, scrHeadY;
    float scrRadX, scrRadY;
    float scrZ;                   /* GS 24-bit integer Z at fighter center */
    float feetZ;                  /* GS 24-bit integer Z at fighter feet (ground contact check) */
    float coreR, coreG, coreB;    /* raw BT3 aura->colorStart for hue classification */
    float alpha;                  /* overall visibility 0..1 */
    float chargeLevel;            /* 0..1 */
    float burstAmount;            /* 0..1 */
    float camRight[3];            /* world-space camera right basis vector */
    float camUp[3];               /* world-space camera up basis vector */
    float camFwd[3];              /* world-space camera forward basis vector */
    float worldUp[3];             /* fighter world-space up axis (head - feet, normalized) */
} PortKiDesc;

/* Settings (persisted in tenkaichi3.ini; F1 > Effects is the sole controller) */
int  PortKiFx_GetEnabled(void);
void PortKiFx_SetEnabled(int on);

int  PortKiFx_GetIntensity(void);
void PortKiFx_SetIntensity(int pct);

int  PortKiFx_GetDistort(void);
void PortKiFx_SetDistort(int on);

int  PortKiFx_GetLightning(void);
void PortKiFx_SetLightning(int pct);

/* Render-only release tail helper (returns 1 for ~8 frames after charge ends so aura fades smoothly) */
int  PortKiFx_StepTail(int objId, int activeNow);

/* Lockless ring buffer: game thread pushes descriptor + emits Port_GsMarker(0x8000 | slot);
   render thread reads descriptor by slot inside GsGpu_Native(). */
int  PortKiFx_PushDesc(const PortKiDesc *desc);
void PortKiFx_ReadDesc(int slot, PortKiDesc *out);

#ifdef __cplusplus
}
#endif

#endif
