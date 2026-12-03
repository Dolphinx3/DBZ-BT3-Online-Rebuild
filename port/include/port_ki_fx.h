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
    float scrCenterX, scrCenterY; /* raw GS pixels (scr.x / 16.0f, before XYOFFSET subtraction) */
    float scrFeetX, scrFeetY;
    float scrHeadX, scrHeadY;
    float scrRadX, scrRadY;
    float scrZ;                   /* GS 24-bit integer Z (larger = closer to camera) */
    float coreR, coreG, coreB;
    float edgeR, edgeG, edgeB;
    float sparkR, sparkG, sparkB;
    float alpha;                  /* overall visibility 0..1 */
    float chargeLevel;            /* 0..1 */
    float burstAmount;            /* 0..1 */
    float auraType;               /* aura->type as float */
    int   isCharging;             /* 1 = active Ki charge barrier, 0 = MAX Power aura */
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

int  PortKiFx_GetMaxAura(void);
void PortKiFx_SetMaxAura(int on);

/* Lockless ring buffer: game thread pushes descriptor + emits Port_GsMarker(0x8000 | slot);
   render thread reads descriptor by slot inside GsGpu_Native(). */
int  PortKiFx_PushDesc(const PortKiDesc *desc);
void PortKiFx_ReadDesc(int slot, PortKiDesc *out);

#ifdef __cplusplus
}
#endif

#endif
