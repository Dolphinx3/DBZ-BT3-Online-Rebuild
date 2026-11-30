#ifndef PORT_TITLE_H
#define PORT_TITLE_H

#ifdef __cplusplus
extern "C" {
#endif

typedef struct PortTitleState {
    int active;       /* 1 while Title_Run's interactive loop is running and mcState == 0 */
    int state;        /* 0: intro, 1: PRESS START, 2: NEW GAME / CONTINUE menu */
    int cursor;       /* 0: NUEVA PARTIDA, 1: CONTINUAR */
    int itemCount;    /* 1: only New Game, 2: New Game + Continue */
    int fading;       /* 1 while fading out / leaving title screen */
    int scene3dReady; /* 1 when real 3D ChrView scene & fighter model are visible */
    int activeChara;  /* current 3D GT character slot (0..7) shown on screen */
} PortTitleState;

/* Called from src/menu/menu_a_c.c (game thread) — presentation only, never touches game state/RNG. */
void PortTitle_Sync(int active, int state, int cursor, int itemCount, int fading, int scene3dReady, int activeChara);

/* Called from port/src/gs/ui_title.cpp (render thread) to read the latest atomic snapshot. */
void PortTitle_Read(PortTitleState *out);

/* Settings (saved in settings.ini and toggled live in F1 menu) */
int  PortTitle_GetEnabled(void);
void PortTitle_SetEnabled(int on);

int  PortTitle_GetMode3D(void);      /* 1: Real 3D Game Models (ChrView), 0: 16-frame Sprite Sheet */
void PortTitle_SetMode3D(int on);
int  PortTitle_GetCharaIdx(void);    /* 0: Auto-Rotate GT, 1..8: specific GT fighter */
void PortTitle_SetCharaIdx(int idx);

int  PortTitle_GetKeyMode(void);     /* 0: Green Screen + Despill, 1: White/Solid Flood-Fill, 2: None */
void PortTitle_SetKeyMode(int mode);
int  PortTitle_GetKeyTol(void);      /* 10..110 (default 48) */
void PortTitle_SetKeyTol(int tol);

int  PortTitle_GetGrid(void);        /* 0: 4x4 (16 fr), 1: 8x2 (16 fr), 2: 16x1, 3: 1x1 */
void PortTitle_SetGrid(int grid);
int  PortTitle_GetFps(void);         /* 1..30 (default 12) */
void PortTitle_SetFps(int fps);

int  PortTitle_GetScale(void);       /* 30..220 percent (default 100) */
void PortTitle_SetScale(int scale);
int  PortTitle_GetOffX(void);        /* -45..45 percent (default 0) */
void PortTitle_SetOffX(int offX);
int  PortTitle_GetOffY(void);        /* -35..35 percent (default 0) */
void PortTitle_SetOffY(int offY);
int  PortTitle_GetFlipX(void);       /* 0: Normal (->), 1: Flipped (<-) */
void PortTitle_SetFlipX(int flip);

#ifdef __cplusplus
}
#endif

#endif /* PORT_TITLE_H */
