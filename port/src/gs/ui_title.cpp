// Native PC AAA+ Dragon Ball GT Title Screen (Press Start -> Nueva Partida / Continuar)
// Classic 90s DBZ Movies palette + Futuristic Anime Scouter HUD + 16-frame Sprite Sheet engine with Green Screen Chroma Key.
// 100% presentation-only (render thread); zero impact on game simulation, RNG, rollback or online matchmaking.
#include "imgui.h"
#include "port_title.h"
#include <SDL3/SDL.h>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>

extern uint8_t *UiImage_LoadKeyed(const char *path, int keyMode, int keyTol, int *w, int *h); // ui_image.cpp
extern ImTextureID Ui_UploadRgbaTex(uint8_t *pix, int w, int h);                               // ui.cpp
extern void Ui_ReleaseRgbaTex(ImTextureID id);                                                 // ui.cpp

struct TitleTex {
    ImTextureID id;
    int w;
    int h;
    char loadedName[96];
};

static TitleTex sTexBg     = {0, 0, 0, ""};
static TitleTex sTexCenter = {0, 0, 0, ""};
static TitleTex sTexLeft   = {0, 0, 0, ""};
static TitleTex sTexRight  = {0, 0, 0, ""};
static bool sAssetsChecked = false;
static int sLoadedKeyMode  = -1;
static int sLoadedKeyTol   = -1;

static int sPrevState      = -1;
static int sPrevCursor     = -1;
static bool sWasActive     = false;
static float sFlashAlpha   = 0.0f;
static float sBlackCover   = 1.0f;
static float sShockR       = 0.0f;
static float sShockAlpha   = 0.0f;
static int   sShockCyan    = 0;
static double sLastTick    = 0.0;

static const char *const kGtCharaNames[8] = {
    "GOGETA SUPER SAIYAN 4",
    "GOKU (GT) SUPER SAIYAN 4",
    "VEGETA SUPER SAIYAN 4",
    "OMEGA SHENRON",
    "SUPER BABY 2",
    "SUPER 17",
    "NUOVA SHENRON",
    "GOKU (GT)"
};

static void release_tex(TitleTex &t) {
    if (t.id != 0) {
        Ui_ReleaseRgbaTex(t.id);
        t.id = 0;
        t.w = 0;
        t.h = 0;
        t.loadedName[0] = '\0';
    }
}

static bool try_load_candidates(TitleTex &dst, const char *const *paths, int count, int keyMode, int keyTol) {
    release_tex(dst);
    for (int i = 0; i < count; i++) {
        int w = 0, h = 0;
        uint8_t *pix = UiImage_LoadKeyed(paths[i], keyMode, keyTol, &w, &h);
        if (pix != NULL) {
            ImTextureID id = Ui_UploadRgbaTex(pix, w, h); // takes ownership of pix
            if (id != 0) {
                dst.id = id;
                dst.w = w;
                dst.h = h;
                snprintf(dst.loadedName, sizeof(dst.loadedName), "%s", paths[i]);
                return true;
            }
        }
    }
    return false;
}

void UiTitle_ReloadAssets(void) {
    int km = PortTitle_GetKeyMode();
    int kt = PortTitle_GetKeyTol();

    static const char *const kBgPaths[] = {
        "title_art/bg.png", "title_art/bg.jpg", "title_art/bg.jpeg", "title_art/bg.bmp"
    };
    static const char *const kCenterPaths[] = {
        "title_art/char_center_sheet.png", "title_art/char_center_sheet.jpg",
        "title_art/char_center.png", "title_art/char_center.jpg", "title_art/gogeta4.png"
    };
    static const char *const kLeftPaths[] = {
        "title_art/char_left_sheet.png", "title_art/char_left.png", "title_art/char_left.jpg"
    };
    static const char *const kRightPaths[] = {
        "title_art/char_right_sheet.png", "title_art/char_right.png", "title_art/char_right.jpg"
    };

    try_load_candidates(sTexBg, kBgPaths, 4, 2, kt); // background never chroma-keyed
    try_load_candidates(sTexCenter, kCenterPaths, 5, km, kt);
    try_load_candidates(sTexLeft, kLeftPaths, 3, km, kt);
    try_load_candidates(sTexRight, kRightPaths, 3, km, kt);

    sAssetsChecked = true;
    sLoadedKeyMode = km;
    sLoadedKeyTol  = kt;
}

static void grid_dims(int grid, int *cols, int *rows) {
    switch (grid) {
    case 1:  *cols = 8;  *rows = 2; break;
    case 2:  *cols = 16; *rows = 1; break;
    case 3:  *cols = 1;  *rows = 1; break;
    default: *cols = 4;  *rows = 4; break;
    }
}

static ImU32 col_a(int r, int g, int b, float a) {
    int ia = (int)(a * 255.0f);
    if (ia < 0) ia = 0;
    if (ia > 255) ia = 255;
    return IM_COL32(r, g, b, ia);
}

static void draw_dragon_ball(ImDrawList *dl, float cx, float cy, float r, int stars, float alpha) {
    if (r < 2.0f || alpha <= 0.01f) return;
    dl->AddCircleFilled(ImVec2(cx, cy), r, col_a(235, 110, 0, alpha), 24);
    dl->AddCircleFilled(ImVec2(cx - r * 0.14f, cy - r * 0.14f), r * 0.72f, col_a(255, 195, 30, alpha * 0.85f), 20);
    dl->AddCircle(ImVec2(cx, cy), r, col_a(5, 8, 17, alpha), 24, r * 0.12f > 1.2f ? r * 0.12f : 1.2f);
    // Red stars
    float sr = stars == 1 ? 0.0f : r * 0.36f;
    float dot = r * 0.13f;
    if (dot < 1.2f) dot = 1.2f;
    for (int s = 0; s < stars; s++) {
        float ang = (float)s * (6.2831853f / (float)stars);
        dl->AddCircleFilled(ImVec2(cx + cosf(ang) * sr, cy + sinf(ang) * sr), dot, col_a(185, 22, 22, alpha), 8);
    }
    // Specular highlight
    dl->AddCircleFilled(ImVec2(cx - r * 0.33f, cy - r * 0.33f), r * 0.22f, col_a(255, 255, 235, alpha * 0.75f), 12);
}

static void draw_sprite_sheet(ImDrawList *dl, const TitleTex &tex, double tSec,
                              float baseCx, float baseBottomY, float maxW, float maxH,
                              int cols, int rows, int fps, float scaleMult, float offXPct, float offYPct,
                              bool flipX, float W, float H, float alpha) {
    if (tex.id == 0 || tex.w <= 0 || tex.h <= 0) return;
    if (cols < 1) cols = 1;
    if (rows < 1) rows = 1;
    if (fps < 1) fps = 1;

    int total = cols * rows;
    int idx = (int)(tSec * (double)fps) % total;
    if (idx < 0) idx = 0;
    int col = idx % cols;
    int row = idx / cols;

    float u0 = (float)col / (float)cols;
    float v0 = (float)row / (float)rows;
    float u1 = (float)(col + 1) / (float)cols;
    float v1 = (float)(row + 1) / (float)rows;
    if (flipX) {
        float tmp = u0; u0 = u1; u1 = tmp;
    }

    float frameW = (float)tex.w / (float)cols;
    float frameH = (float)tex.h / (float)rows;
    float fit = (maxW / frameW < maxH / frameH) ? (maxW / frameW) : (maxH / frameH);
    float dw = frameW * fit * scaleMult;
    float dh = frameH * fit * scaleMult;

    float cx = baseCx + (offXPct * 0.01f) * W;
    float bottomY = baseBottomY + (offYPct * 0.01f) * H;
    ImVec2 p0(cx - dw * 0.5f, bottomY - dh);
    ImVec2 p1(cx + dw * 0.5f, bottomY);

    dl->AddImage(ImTextureRef(tex.id), p0, p1, ImVec2(u0, v0), ImVec2(u1, v1), col_a(255, 255, 255, alpha));
}

static void draw_plate(ImDrawList *dl, ImVec2 p0, ImVec2 p1, float cut, ImU32 fillL, ImU32 fillR, ImU32 border, float borderW) {
    ImVec2 pts[4] = {
        ImVec2(p0.x, p0.y),
        ImVec2(p1.x - cut, p0.y),
        ImVec2(p1.x, p1.y),
        ImVec2(p0.x + cut * 0.45f, p1.y)
    };
    // Hard anime ink shadow
    ImVec2 sh[4] = {
        ImVec2(pts[0].x + 5.0f, pts[0].y + 5.0f),
        ImVec2(pts[1].x + 5.0f, pts[1].y + 5.0f),
        ImVec2(pts[2].x + 5.0f, pts[2].y + 5.0f),
        ImVec2(pts[3].x + 5.0f, pts[3].y + 5.0f)
    };
    dl->AddConvexPolyFilled(sh, 4, IM_COL32(5, 8, 17, 235));
    // Base fill (interpolated via two halves for crisp gradient feel)
    dl->AddConvexPolyFilled(pts, 4, fillL);
    ImVec2 midPts[4] = {
        ImVec2((pts[0].x + pts[1].x) * 0.5f, pts[0].y),
        pts[1],
        pts[2],
        ImVec2((pts[3].x + pts[2].x) * 0.5f, pts[3].y)
    };
    dl->AddConvexPolyFilled(midPts, 4, fillR);
    dl->AddPolyline(pts, 4, border, ImDrawFlags_Closed, borderW);
}

static void draw_text_ink(ImDrawList *dl, ImFont *font, float fontSize, ImVec2 pos, ImU32 col, const char *text, float alpha) {
    ImU32 ink = col_a(5, 8, 17, alpha);
    dl->AddText(font, fontSize, ImVec2(pos.x + 2.0f, pos.y + 2.0f), ink, text);
    dl->AddText(font, fontSize, ImVec2(pos.x - 1.5f, pos.y - 1.5f), ink, text);
    dl->AddText(font, fontSize, ImVec2(pos.x + 2.0f, pos.y - 1.5f), ink, text);
    dl->AddText(font, fontSize, ImVec2(pos.x - 1.5f, pos.y + 2.0f), ink, text);
    dl->AddText(font, fontSize, pos, col, text);
}

int UiTitle_IsActive(void) {
    if (!PortTitle_GetEnabled()) {
        return 0;
    }
    PortTitleState st;
    PortTitle_Read(&st);
    return st.active ? 1 : 0;
}

void UiTitle_Draw(void) {
    if (!PortTitle_GetEnabled()) {
        return;
    }

    PortTitleState st;
    PortTitle_Read(&st);
    if (!st.active) {
        sPrevState  = -1;
        sPrevCursor = -1;
        sWasActive  = false;
        sBlackCover = 1.0f;
        sShockAlpha = 0.0f;
        return;
    }

    bool mode3d = PortTitle_GetMode3D() != 0;
    if (!mode3d) {
        int km = PortTitle_GetKeyMode();
        int kt = PortTitle_GetKeyTol();
        if (!sAssetsChecked || km != sLoadedKeyMode || kt != sLoadedKeyTol) {
            UiTitle_ReloadAssets();
        }
    }

    double nowSec = (double)SDL_GetTicks() * 0.001;
    float dt = sLastTick > 0.0 ? (float)(nowSec - sLastTick) : 0.016f;
    if (dt < 0.0f || dt > 0.1f) dt = 0.016f;
    sLastTick = nowSec;

    if (!sWasActive) {
        sWasActive  = true;
        sBlackCover = 1.0f; // smooth fade-in from solid black (never flashes old PS2 title!)
    }

    if (sPrevState == 1 && st.state == 2) {
        sFlashAlpha = 0.78f;
        sShockR = 0.04f;
        sShockAlpha = 0.95f;
        sShockCyan = 0;
    } else if (st.state >= 2 && sPrevCursor >= 0 && sPrevCursor != st.cursor) {
        sShockR = 0.04f;
        sShockAlpha = 0.75f;
        sShockCyan = st.cursor == 1 ? 1 : 0;
    }
    sPrevState  = st.state;
    sPrevCursor = st.cursor;

    if (sFlashAlpha > 0.0f) {
        sFlashAlpha -= dt * 2.4f;
        if (sFlashAlpha < 0.0f) sFlashAlpha = 0.0f;
    }
    if (sShockAlpha > 0.0f) {
        sShockR += dt * 1.15f;
        sShockAlpha -= dt * 1.85f;
        if (sShockAlpha < 0.0f) sShockAlpha = 0.0f;
    }
    if (st.fading) {
        // Fade to solid black ON TOP of our HUD so old PS2 menu NEVER peeks through!
        sBlackCover += dt * 3.2f;
        if (sBlackCover > 1.0f) sBlackCover = 1.0f;
    } else if (mode3d && !st.scene3dReady) {
        // Hold clean black curtain for the first few frames while the 3D GT model finishes loading
        sBlackCover = 1.0f;
    } else if (sBlackCover > 0.0f) {
        sBlackCover -= dt * 2.6f;
        if (sBlackCover < 0.0f) sBlackCover = 0.0f;
    }

    ImGuiIO &io = ImGui::GetIO();
    float W = io.DisplaySize.x;
    float H = io.DisplaySize.y;
    if (W < 100.0f || H < 100.0f) return;

    float u = H / 720.0f;
    if (u < 0.65f) u = 0.65f;
    float A = 1.0f;

    ImGui::SetNextWindowPos(ImVec2(0.0f, 0.0f), ImGuiCond_Always);
    ImGui::SetNextWindowSize(ImVec2(W, H), ImGuiCond_Always);
    ImGuiWindowFlags wf = ImGuiWindowFlags_NoDecoration | ImGuiWindowFlags_NoInputs |
                          ImGuiWindowFlags_NoNav | ImGuiWindowFlags_NoSavedSettings |
                          ImGuiWindowFlags_NoBringToFrontOnFocus | ImGuiWindowFlags_NoBackground;
    if (!ImGui::Begin("##gt_title_aaa", NULL, wf)) {
        ImGui::End();
        return;
    }

    ImDrawList *dl = ImGui::GetWindowDrawList();
    ImFont *font = ImGui::GetFont();
    float fx = W * 0.68f, fy = H * 0.56f;

    if (!mode3d) {
        // ---- 2D HD SPRITE SHEET BACKDROP (Classic 90s DBZ Movie Sky + 16-Frame Gogeta SSJ4) ----
        dl->AddRectFilledMultiColor(ImVec2(0, 0), ImVec2(W, H * 0.56f),
                                    col_a(5, 11, 36, A), col_a(10, 24, 68, A),
                                    col_a(28, 68, 148, A), col_a(16, 40, 98, A));
        dl->AddRectFilledMultiColor(ImVec2(0, H * 0.56f), ImVec2(W, H * 0.86f),
                                    col_a(16, 40, 98, A), col_a(28, 68, 148, A),
                                    col_a(235, 118, 22, A), col_a(180, 62, 12, A));
        dl->AddRectFilledMultiColor(ImVec2(0, H * 0.86f), ImVec2(W, H),
                                    col_a(180, 62, 12, A), col_a(245, 165, 38, A),
                                    col_a(26, 10, 8, A), col_a(12, 6, 12, A));

        if (sTexBg.id != 0) {
            dl->AddImage(ImTextureRef(sTexBg.id), ImVec2(0, 0), ImVec2(W, H), ImVec2(0, 0), ImVec2(1, 1), col_a(255, 255, 255, A * 0.82f));
        }

        dl->AddCircleFilled(ImVec2(fx, fy), W * 0.30f, col_a(255, 140, 25, A * 0.16f), 48);
        dl->AddCircleFilled(ImVec2(fx, fy), W * 0.16f, col_a(255, 200, 60, A * 0.28f), 40);
        dl->AddCircleFilled(ImVec2(fx, fy), W * 0.07f, col_a(255, 248, 200, A * 0.48f), 32);

        for (int i = 0; i < 12; i++) {
            float ang = (float)i * (6.2831853f / 12.0f) + (float)nowSec * 0.08f;
            float r = W * 0.95f;
            ImVec2 tri[3] = {
                ImVec2(fx, fy),
                ImVec2(fx + cosf(ang) * r, fy + sinf(ang) * r),
                ImVec2(fx + cosf(ang + 0.095f) * r, fy + sinf(ang + 0.095f) * r)
            };
            dl->AddTriangleFilled(tri[0], tri[1], tri[2], (i & 1) ? col_a(0, 229, 255, A * 0.035f) : col_a(255, 224, 130, A * 0.055f));
        }

        for (int c = 0; c < 6; c++) {
            float phase = fmodf((float)c * 0.24f + (float)nowSec * (0.012f + (c % 3) * 0.005f), 1.45f) - 0.22f;
            float cx = phase * W;
            float cy = (0.14f + (c % 3) * 0.13f) * H;
            float rw = (0.12f + (c % 2) * 0.05f) * W;
            float rh = (0.028f + (c % 3) * 0.010f) * H;
            dl->AddEllipseFilled(ImVec2(cx, cy + rh * 0.25f), ImVec2(rw, rh), col_a(255, 160, 48, A * 0.28f));
            dl->AddEllipseFilled(ImVec2(cx, cy), ImVec2(rw * 0.95f, rh * 0.88f), col_a(14, 28, 72, A * 0.52f));
        }

        ImVec2 spires[10] = {
            ImVec2(0, H), ImVec2(0, H * 0.87f), ImVec2(W * 0.14f, H * 0.81f), ImVec2(W * 0.28f, H * 0.86f),
            ImVec2(W * 0.42f, H * 0.79f), ImVec2(W * 0.57f, H * 0.86f), ImVec2(W * 0.73f, H * 0.82f),
            ImVec2(W * 0.86f, H * 0.75f), ImVec2(W, H * 0.80f), ImVec2(W, H)
        };
        dl->AddConvexPolyFilled(spires, 10, col_a(7, 12, 28, A * 0.92f));
        dl->AddPolyline(spires + 1, 8, col_a(255, 175, 60, A * 0.45f), 0, 1.5f * u);

        for (int i = 0; i < 7; i++) {
            float ang = (float)i * (6.2831853f / 7.0f) + (float)nowSec * (0.22f + (i % 2) * 0.05f);
            float depth = sinf(ang);
            if (depth <= 0.0f) {
                float bx = fx + cosf(ang) * W * (0.24f + (i % 2) * 0.06f);
                float by = fy * 0.92f + depth * H * (0.11f + (i % 3) * 0.03f);
                draw_dragon_ball(dl, bx, by, (6.0f + (depth + 1.0f) * 3.5f) * u, i + 1, A * 0.55f);
            }
        }

        int cols = 4, rows = 4;
        grid_dims(PortTitle_GetGrid(), &cols, &rows);
        int fps      = PortTitle_GetFps();
        float scaleM = (float)PortTitle_GetScale() * 0.01f;
        float offX   = (float)PortTitle_GetOffX();
        float offY   = (float)PortTitle_GetOffY();
        bool flipX   = PortTitle_GetFlipX() != 0;
        float bob    = sinf((float)nowSec * 2.4f) * 5.0f * u;

        if (sTexLeft.id != 0) {
            draw_sprite_sheet(dl, sTexLeft, nowSec, W * 0.52f, H * 0.98f, W * 0.36f, H * 0.80f,
                              cols, rows, fps, scaleM, offX, offY, flipX, W, H, A);
        }
        if (sTexRight.id != 0) {
            draw_sprite_sheet(dl, sTexRight, nowSec, W * 0.85f, H * 0.98f, W * 0.36f, H * 0.80f,
                              cols, rows, fps, scaleM, offX, offY, flipX, W, H, A);
        }
        if (sTexCenter.id != 0) {
            draw_sprite_sheet(dl, sTexCenter, nowSec, W * 0.68f, H * 0.99f + bob, W * 0.54f, H * 0.93f,
                              cols, rows, fps, scaleM, offX, offY, flipX, W, H, A);
        }
    } else {
        // ---- REAL 3D GAME SCENE MODE (Transparent atmospheric rim & subtle vignette over live ChrView 3D!) ----
        dl->AddRectFilledMultiColor(ImVec2(0, 0), ImVec2(W, H * 0.16f),
                                    col_a(3, 7, 20, A * 0.65f), col_a(3, 7, 20, A * 0.65f),
                                    col_a(3, 7, 20, 0.0f), col_a(3, 7, 20, 0.0f));
        dl->AddRectFilledMultiColor(ImVec2(0, H * 0.82f), ImVec2(W, H),
                                    col_a(3, 7, 20, 0.0f), col_a(3, 7, 20, 0.0f),
                                    col_a(3, 7, 20, A * 0.78f), col_a(3, 7, 20, A * 0.78f));
    }

    // 7. Front Orbiting Dragon Balls (framing the live 3D fighter or sprite sheet)
    for (int i = 0; i < 7; i++) {
        float ang = (float)i * (6.2831853f / 7.0f) + (float)nowSec * (0.22f + (i % 2) * 0.05f);
        float depth = sinf(ang);
        if (depth > 0.0f) {
            float bx = fx + cosf(ang) * W * (0.25f + (i % 2) * 0.05f);
            float by = fy * 0.92f + depth * H * (0.11f + (i % 3) * 0.03f);
            draw_dragon_ball(dl, bx, by, (7.5f + depth * 5.5f) * u, i + 1, A * (mode3d ? 0.78f : 0.92f));
        }
    }

    // 8. Rising Golden / Crimson / Cyan Anime Ki Streaks
    for (int i = 0; i < 36; i++) {
        float seed = (float)i * 1.6180339f;
        float px = fmodf(0.28f + fmodf(seed * 7.13f, 0.72f), 1.0f) * W;
        float py = (1.08f - fmodf(seed + (float)nowSec * (0.14f + (i % 4) * 0.05f), 1.18f)) * H;
        float len = (10.0f + (i % 5) * 6.0f) * u;
        ImU32 sc = (i % 4 == 0) ? col_a(255, 224, 71, A * 0.65f)
                 : (i % 4 == 1) ? col_a(255, 107, 0, A * 0.62f)
                 : (i % 4 == 2) ? col_a(235, 38, 52, A * 0.58f)
                                : col_a(0, 240, 255, A * 0.60f);
        dl->AddLine(ImVec2(px, py), ImVec2(px, py + len), sc, 1.5f * u);
    }

    // 9. Shockwave Ring on START / Option Switch
    if (sShockAlpha > 0.01f) {
        ImU32 swCol = sShockCyan ? col_a(0, 240, 255, sShockAlpha) : col_a(255, 208, 0, sShockAlpha);
        dl->AddCircle(ImVec2(fx, fy), sShockR * W, swCol, 72, (3.5f * sShockAlpha + 1.0f) * u);
    }

    // 10. Futuristic 3050 Scouter Precision Vector Rings & Live 3D Character Telemetry (Top Right)
    ImVec2 rc(W - 60.0f * u, 60.0f * u);
    dl->AddCircle(rc, 115.0f * u, col_a(0, 240, 255, A * 0.28f), 64, 1.3f * u);
    dl->AddCircle(rc, 82.0f * u, col_a(255, 208, 0, A * 0.24f), 48, 1.2f * u);
    float ringA = (float)nowSec * 0.48f;
    for (int k = 0; k < 4; k++) {
        float a = ringA + (float)k * 1.5707963f;
        dl->AddLine(ImVec2(rc.x + cosf(a) * 98.0f * u, rc.y + sinf(a) * 98.0f * u),
                    ImVec2(rc.x + cosf(a) * 124.0f * u, rc.y + sinf(a) * 124.0f * u),
                    col_a(0, 240, 255, A * 0.50f), 2.0f * u);
    }
    if (mode3d) {
        int ci = st.activeChara >= 0 && st.activeChara < 8 ? st.activeChara : 0;
        char tag[96];
        snprintf(tag, sizeof(tag), "3D LIVE // %s", kGtCharaNames[ci]);
        ImVec2 tsz = font->CalcTextSizeA(13.0f * u, 600.0f, 0.0f, tag);
        float tx = W - tsz.x - 36.0f * u, ty = 26.0f * u;
        dl->AddRectFilled(ImVec2(tx - 12.0f * u, ty - 4.0f * u), ImVec2(W - 22.0f * u, ty + tsz.y + 5.0f * u), col_a(4, 9, 24, A * 0.72f));
        dl->AddRectFilled(ImVec2(W - 25.0f * u, ty - 4.0f * u), ImVec2(W - 22.0f * u, ty + tsz.y + 5.0f * u), col_a(0, 240, 255, A));
        draw_text_ink(dl, font, 13.0f * u, ImVec2(tx, ty), col_a(255, 241, 184, A), tag, A);
    }

    // 11. Left Cinematic Scrim for Razor-Sharp Readability over Live 3D
    dl->AddRectFilledMultiColor(ImVec2(0, 0), ImVec2(W * 0.46f, H),
                                col_a(4, 9, 24, A * (mode3d ? 0.84f : 0.90f)), col_a(8, 19, 48, 0.0f),
                                col_a(8, 19, 48, 0.0f), col_a(4, 9, 24, A * (mode3d ? 0.84f : 0.90f)));

    // Corner Calibration Brackets
    float m = 22.0f * u;
    dl->AddLine(ImVec2(m, m + 36.0f * u), ImVec2(m, m), col_a(0, 240, 255, A * 0.70f), 2.0f * u);
    dl->AddLine(ImVec2(m, m), ImVec2(m + 48.0f * u, m), col_a(0, 240, 255, A * 0.70f), 2.0f * u);
    dl->AddLine(ImVec2(W - m, H - m - 36.0f * u), ImVec2(W - m, H - m), col_a(255, 208, 0, A * 0.70f), 2.0f * u);
    dl->AddLine(ImVec2(W - m, H - m), ImVec2(W - m - 48.0f * u, H - m), col_a(255, 208, 0, A * 0.70f), 2.0f * u);

    // 12. Title Emblem Block (Top Left)
    float lx = 46.0f * u, ly = 42.0f * u;
    draw_plate(dl, ImVec2(lx, ly), ImVec2(lx + 195.0f * u, ly + 26.0f * u), 12.0f * u,
               col_a(200, 25, 34, A), col_a(255, 78, 0, A), col_a(5, 8, 17, A), 2.0f * u);
    draw_text_ink(dl, font, 14.0f * u, ImVec2(lx + 16.0f * u, ly + 5.0f * u), col_a(255, 247, 178, A), "DRAGON BALL GT", A);

    draw_text_ink(dl, font, 48.0f * u, ImVec2(lx, ly + 36.0f * u), col_a(255, 214, 38, A), "BUDOKAI", A);
    draw_text_ink(dl, font, 48.0f * u, ImVec2(lx, ly + 82.0f * u), col_a(255, 255, 255, A), "TENKAICHI 3", A);

    dl->AddRectFilled(ImVec2(lx, ly + 138.0f * u), ImVec2(lx + 68.0f * u, ly + 141.0f * u), col_a(0, 240, 255, A));
    draw_text_ink(dl, font, 14.0f * u, ImVec2(lx + 78.0f * u, ly + 131.0f * u), col_a(255, 241, 184, A), "ONLINE REBUILD", A);

    // 13. Interactive 3050 Holographic Command Blades (Exact sync with src/menu/menu_a_c.c!)
    float my = H * 0.52f;
    float pw = 340.0f * u, ph = 64.0f * u;

    if (st.state <= 1) {
        float pulse = 0.72f + 0.28f * sinf((float)nowSec * 4.2f);
        draw_plate(dl, ImVec2(lx, my), ImVec2(lx + pw, my + ph), 22.0f * u,
                   col_a(6, 16, 44, A * 0.90f), col_a(14, 36, 86, A * 0.90f),
                   col_a(0, 240, 255, A * pulse), 2.6f * u);
        draw_dragon_ball(dl, lx + 28.0f * u, my + ph * 0.5f, 11.0f * u, 4, A * pulse);
        draw_text_ink(dl, font, 23.0f * u, ImVec2(lx + 50.0f * u, my + 12.0f * u), col_a(255, 252, 224, A * pulse), "PULSA START", A);
        draw_text_ink(dl, font, 12.0f * u, ImVec2(lx + 50.0f * u, my + 40.0f * u), col_a(0, 240, 255, A * 0.92f), "PRESS START / ENTER", A);
    } else {
        // TWO COMPLETELY DISTINCT OPTIONS — cursor 0 = NUEVA PARTIDA (SSJ4 Gold/Crimson), cursor 1 = CONTINUAR (Big Bang Cyan/Gold)
        const char *titles[2]    = {"01 // NUEVA PARTIDA", "02 // CONTINUAR"};
        const char *subtitles[2] = {
            "INICIAR NUEVA AVENTURA (CREAR GUARDADO)",
            st.itemCount >= 2 ? "CARGAR PARTIDA GUARDADA (MEMORY CARD)" : "NO HAY PARTIDA GUARDADA"
        };

        for (int i = 0; i < 2; i++) {
            bool enabled  = (i == 0) || (st.itemCount >= 2);
            bool selected = enabled && (st.cursor == i);
            float y0 = my - 18.0f * u + (float)i * (ph + 16.0f * u);
            float xOff = selected ? 16.0f * u : 0.0f;
            float itemA = enabled ? A : A * 0.45f;

            ImU32 fL, fR, br;
            if (selected && i == 0) {
                fL = col_a(255, 208, 0, itemA);
                fR = col_a(217, 36, 28, itemA);
                br = col_a(255, 252, 224, itemA);
            } else if (selected && i == 1) {
                fL = col_a(0, 235, 255, itemA);
                fR = col_a(18, 88, 210, itemA);
                br = col_a(255, 252, 224, itemA);
            } else {
                fL = col_a(6, 14, 38, itemA * 0.88f);
                fR = col_a(12, 26, 64, itemA * 0.88f);
                br = col_a(0, 240, 255, itemA * 0.42f);
            }

            draw_plate(dl, ImVec2(lx + xOff, y0), ImVec2(lx + xOff + pw, y0 + ph), 22.0f * u, fL, fR, br, selected ? 2.8f * u : 1.5f * u);

            if (selected) {
                draw_dragon_ball(dl, lx + xOff + 26.0f * u, y0 + ph * 0.5f, 11.0f * u, 4, itemA);
                dl->AddText(font, 22.0f * u, ImVec2(lx + xOff + 48.0f * u, y0 + 11.0f * u), col_a(5, 8, 17, itemA), titles[i]);
                dl->AddText(font, 11.0f * u, ImVec2(lx + xOff + 48.0f * u, y0 + 39.0f * u), col_a(18, 12, 8, itemA * 0.92f), subtitles[i]);
            } else {
                draw_text_ink(dl, font, 21.0f * u, ImVec2(lx + xOff + 24.0f * u, y0 + 11.0f * u), col_a(235, 242, 255, itemA), titles[i], itemA);
                draw_text_ink(dl, font, 11.0f * u, ImVec2(lx + xOff + 24.0f * u, y0 + 39.0f * u), col_a(160, 215, 248, itemA * 0.85f), subtitles[i], itemA);
            }
        }
    }

    // 14. Tactical Bottom Hint Strip
    draw_text_ink(dl, font, 12.5f * u, ImVec2(lx, H - 34.0f * u),
                  col_a(255, 241, 184, A * 0.88f),
                  "[ARRIBA / ABAJO] ELEGIR   |   [X / ENTER] ACEPTAR   |   [F1] AJUSTES / MENU CLASICO", A);

    // 15. Cinematic Ki Impact Flash on START
    if (sFlashAlpha > 0.01f) {
        dl->AddRectFilled(ImVec2(0, 0), ImVec2(W, H), col_a(255, 235, 160, sFlashAlpha * 0.50f));
    }

    // 16. Smooth Black Curtain on Enter (1 -> 0) and Exit (0 -> 1) so classic PS2 title never flashes through
    if (sBlackCover > 0.005f) {
        dl->AddRectFilled(ImVec2(0, 0), ImVec2(W, H), col_a(0, 0, 0, sBlackCover));
    }

    ImGui::End();
}

// Settings UI rendered inside the F1 Settings Window (Video / Interfaz tab)
void UiTitle_DrawSettings(void) {
    ImGui::Spacing();
    ImGui::SeparatorText("Menu Principal Moderno GT (3D Real / Sprite Sheet)");

    bool on = PortTitle_GetEnabled() != 0;
    if (ImGui::Checkbox("Activar Menu Principal Moderno GT (Nueva Partida / Continuar)", &on)) {
        PortTitle_SetEnabled(on ? 1 : 0);
    }
    ImGui::SetItemTooltip("Unica opcion que controla si se muestra el Menu Principal Moderno GT o el clasico de PS2.");

    if (on) {
        static const char *const kVisualModes[] = {
            "Sprite Sheet 16 Frames (2D HD)",
            "Escena 3D Real del Juego (Modelos GT)"
        };
        int m3d = PortTitle_GetMode3D();
        if (ImGui::Combo("Modo Visual del Menu Principal", &m3d, kVisualModes, 2)) {
            PortTitle_SetMode3D(m3d);
        }

        if (m3d != 0) {
            static const char *const kGtChoices[] = {
                "Rotacion Automatica GT (Todos los personajes)",
                "Gogeta Super Saiyan 4",
                "Goku (GT) Super Saiyan 4",
                "Vegeta Super Saiyan 4",
                "Omega Shenron",
                "Super Baby 2",
                "Super 17",
                "Nuova Shenron",
                "Goku (GT)"
            };
            int ch = PortTitle_GetCharaIdx();
            if (ImGui::Combo("Personaje 3D en Portada", &ch, kGtChoices, 9)) {
                PortTitle_SetCharaIdx(ch);
            }
            ImGui::TextDisabled("Usa los modelos 3D, escenario, iluminacion y animaciones reales del juego en widescreen nativo.");
        } else {
            static const char *const kKeyModes[] = {
                "Green Screen (Chroma Key + Despill)",
                "Fondo Blanco / Solido (Flood-Fill)",
                "Sin recorte (PNG transparente)"
            };
            int km = PortTitle_GetKeyMode();
            if (ImGui::Combo("Recorte de fondo (Sprite Sheet)", &km, kKeyModes, 3)) {
                PortTitle_SetKeyMode(km);
                UiTitle_ReloadAssets();
            }

            int kt = PortTitle_GetKeyTol();
            if (ImGui::SliderInt("Fuerza de recorte Green Screen", &kt, 10, 110)) {
                PortTitle_SetKeyTol(kt);
            }
            if (ImGui::IsItemDeactivatedAfterEdit()) {
                UiTitle_ReloadAssets();
            }

            static const char *const kGrids[] = {
                "4 x 4 (16 frames)",
                "8 x 2 (16 frames)",
                "16 x 1 (Tira horizontal)",
                "1 x 1 (Imagen fija)"
            };
            int grid = PortTitle_GetGrid();
            if (ImGui::Combo("Cuadricula Sprite Sheet", &grid, kGrids, 4)) {
                PortTitle_SetGrid(grid);
            }

            int fps = PortTitle_GetFps();
            if (ImGui::SliderInt("Velocidad animacion (FPS)", &fps, 1, 30)) {
                PortTitle_SetFps(fps);
            }

            int sc = PortTitle_GetScale();
            if (ImGui::SliderInt("Tamano Sprite Sheet (%)", &sc, 30, 220)) {
                PortTitle_SetScale(sc);
            }

            int ox = PortTitle_GetOffX();
            if (ImGui::SliderInt("Posicion X (%)", &ox, -45, 45)) {
                PortTitle_SetOffX(ox);
            }

            int oy = PortTitle_GetOffY();
            if (ImGui::SliderInt("Posicion Y (%)", &oy, -35, 35)) {
                PortTitle_SetOffY(oy);
            }

            bool flip = PortTitle_GetFlipX() != 0;
            if (ImGui::Checkbox("Voltear direccion horizontal (Mirar Izquierda <-> Derecha)", &flip)) {
                PortTitle_SetFlipX(flip ? 1 : 0);
            }

            if (ImGui::Button("Recargar imagenes de title_art/")) {
                UiTitle_ReloadAssets();
            }
            ImGui::SameLine();
            if (sTexCenter.id != 0) {
                ImGui::TextDisabled("Cargado: %s (%dx%d)", sTexCenter.loadedName, sTexCenter.w, sTexCenter.h);
            } else {
                ImGui::TextDisabled("Coloca tu sprite sheet en title_art/char_center_sheet.jpg");
            }
        }
    }
    ImGui::Spacing();
}
