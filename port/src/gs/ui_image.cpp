// Loads a picture file (PNG, JPEG, BMP, GIF's first frame, TGA) for the F1 window's wallpaper: stb_image (port/third_party/stb,
// public domain). Big pictures are shrunk (an averaged box, by whole steps) to at most 2048 pixels on the long side: a 4K
// wallpaper would cost 33 MB of video memory for a picture that is seen the size of a window.
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#define STB_IMAGE_IMPLEMENTATION
#define STBI_NO_THREAD_LOCALS
#define STBI_ONLY_PNG
#define STBI_ONLY_JPEG
#define STBI_ONLY_BMP
#define STBI_ONLY_GIF
#define STBI_ONLY_TGA
#include "../../third_party/stb/stb_image.h"

// RGBA8 pixels (malloc'd: the caller frees them, or hands them to make_strip which does), or NULL.
uint8_t *UiImage_Load(const char *path, int *w, int *h) {
    int iw = 0, ih = 0, n = 0;
    unsigned char *src = stbi_load(path, &iw, &ih, &n, 4);

    if (src == NULL || iw <= 0 || ih <= 0) {
        if (src != NULL) {
            stbi_image_free(src);
        }
        return NULL;
    }
    int step = 1;
    while ((iw / step > 2048) || (ih / step > 2048)) {
        step++;
    }
    int ow = iw / step, oh = ih / step;
    uint8_t *out = (uint8_t *)malloc((size_t)ow * (size_t)oh * 4);
    if (out == NULL) {
        stbi_image_free(src);
        return NULL;
    }
    if (step == 1) {
        memcpy(out, src, (size_t)ow * (size_t)oh * 4);
    } else {
        for (int y = 0; y < oh; y++) {
            for (int x = 0; x < ow; x++) {
                unsigned sum[4] = {0, 0, 0, 0};
                for (int dy = 0; dy < step; dy++) {
                    for (int dx = 0; dx < step; dx++) {
                        const unsigned char *p = src + ((size_t)(y * step + dy) * (size_t)iw + (size_t)(x * step + dx)) * 4;
                        for (int c = 0; c < 4; c++) {
                            sum[c] += p[c];
                        }
                    }
                }
                for (int c = 0; c < 4; c++) {
                    out[((size_t)y * (size_t)ow + (size_t)x) * 4 + (size_t)c] = (uint8_t)(sum[c] / (unsigned)(step * step));
                }
            }
        }
    }
    stbi_image_free(src);
    *w = ow;
    *h = oh;
    return out;
}

// Removes green screen with smooth anti-aliased alpha ramp + green spill suppression (zero green halo).
static void apply_green_screen_key(uint8_t *px, int w, int h, int strength) {
    int cutHigh = 92 - (strength * 65) / 100;
    if (cutHigh < 14) cutHigh = 14;
    int cutLow = cutHigh - 26;
    if (cutLow < 4) cutLow = 4;
    int span = cutHigh - cutLow;
    if (span < 1) span = 1;

    size_t n = (size_t)w * (size_t)h;
    for (size_t i = 0; i < n; i++) {
        uint8_t *p = px + i * 4;
        uint8_t a = p[3];
        if (a == 0) continue;
        int r = p[0], g = p[1], b = p[2];
        int maxRB = r > b ? r : b;
        int greenness = g - maxRB;

        if (g > 45 && greenness > cutLow) {
            if (greenness >= cutHigh) {
                p[3] = 0;
            } else {
                int keep = (cutHigh - greenness) * 255 / span;
                if (keep < 0) keep = 0;
                if (keep > 255) keep = 255;
                p[3] = (uint8_t)((a * keep) / 255);
                if (g > maxRB) p[1] = (uint8_t)maxRB;
            }
        } else if (greenness > 6 && g > 50) {
            p[1] = (uint8_t)(maxRB + (greenness * 35) / 100);
        }
    }
}

// Border BFS flood-fill removal for solid/white backgrounds (protects white eyes/teeth inside the character).
static void apply_border_flood_key(uint8_t *px, int w, int h, int tol) {
    if (w < 2 || h < 2) return;
    int corners[4] = {0, w - 1, (h - 1) * w, (h - 1) * w + (w - 1)};
    int br = 0, bg = 0, bb = 0, cnt = 0;
    for (int k = 0; k < 4; k++) {
        uint8_t *c = px + (size_t)corners[k] * 4;
        if (c[3] > 200) {
            br += c[0]; bg += c[1]; bb += c[2];
            cnt++;
        }
    }
    if (cnt == 0) return;
    br /= cnt; bg /= cnt; bb /= cnt;

    size_t total = (size_t)w * (size_t)h;
    uint8_t *vis = (uint8_t *)calloc(total, 1);
    int *q = (int *)malloc(total * sizeof(int));
    if (vis == NULL || q == NULL) {
        free(vis);
        free(q);
        return;
    }

    int tolSq = tol * tol * 3;
    int fTol = tol + 26;
    int featherSq = fTol * fTol * 3;
    int head = 0, tail = 0;

    auto distSq = [&](int pos) -> int {
        uint8_t *p = px + (size_t)pos * 4;
        int dr = (int)p[0] - br, dg = (int)p[1] - bg, db = (int)p[2] - bb;
        return dr * dr + dg * dg + db * db;
    };
    auto tryPush = [&](int x, int y) {
        int pos = y * w + x;
        if (vis[pos]) return;
        if (px[(size_t)pos * 4 + 3] < 16 || distSq(pos) <= tolSq) {
            vis[pos] = 1;
            q[tail++] = pos;
        }
    };

    for (int x = 0; x < w; x++) { tryPush(x, 0); tryPush(x, h - 1); }
    for (int y = 0; y < h; y++) { tryPush(0, y); tryPush(w - 1, y); }

    while (head < tail) {
        int pos = q[head++];
        int x = pos % w, y = pos / w;
        px[(size_t)pos * 4 + 3] = 0;
        if (x > 0) tryPush(x - 1, y);
        if (x + 1 < w) tryPush(x + 1, y);
        if (y > 0) tryPush(x, y - 1);
        if (y + 1 < h) tryPush(x, y + 1);
    }

    for (int y = 1; y < h - 1; y++) {
        for (int x = 1; x < w - 1; x++) {
            int pos = y * w + x;
            if (vis[pos]) continue;
            if (vis[pos - 1] || vis[pos + 1] || vis[pos - w] || vis[pos + w]) {
                int ds = distSq(pos);
                if (ds < featherSq) {
                    int span = featherSq - tolSq;
                    if (span < 1) span = 1;
                    int t = (ds - tolSq) * 255 / span;
                    if (t < 0) t = 0;
                    if (t > 255) t = 255;
                    px[(size_t)pos * 4 + 3] = (uint8_t)((px[(size_t)pos * 4 + 3] * t) / 255);
                }
            }
        }
    }

    free(vis);
    free(q);
}

// Loads a high-res image (up to 4096 px) for the GT Title Screen sprite sheets / art, with optional chroma key:
// keyMode: 0 = Green Screen (Chroma Key + Despill), 1 = Border Flood-Fill (White/Solid), 2 = None (raw PNG).
uint8_t *UiImage_LoadKeyed(const char *path, int keyMode, int keyTol, int *w, int *h) {
    int iw = 0, ih = 0, n = 0;
    unsigned char *src = stbi_load(path, &iw, &ih, &n, 4);

    if (src == NULL || iw <= 0 || ih <= 0) {
        if (src != NULL) {
            stbi_image_free(src);
        }
        return NULL;
    }
    int step = 1;
    while ((iw / step > 4096) || (ih / step > 4096)) {
        step++;
    }
    int ow = iw / step, oh = ih / step;
    uint8_t *out = (uint8_t *)malloc((size_t)ow * (size_t)oh * 4);
    if (out == NULL) {
        stbi_image_free(src);
        return NULL;
    }
    if (step == 1) {
        memcpy(out, src, (size_t)ow * (size_t)oh * 4);
    } else {
        for (int y = 0; y < oh; y++) {
            for (int x = 0; x < ow; x++) {
                unsigned sum[4] = {0, 0, 0, 0};
                for (int dy = 0; dy < step; dy++) {
                    for (int dx = 0; dx < step; dx++) {
                        const unsigned char *p = src + ((size_t)(y * step + dy) * (size_t)iw + (size_t)(x * step + dx)) * 4;
                        for (int c = 0; c < 4; c++) {
                            sum[c] += p[c];
                        }
                    }
                }
                for (int c = 0; c < 4; c++) {
                    out[((size_t)y * (size_t)ow + (size_t)x) * 4 + (size_t)c] = (uint8_t)(sum[c] / (unsigned)(step * step));
                }
            }
        }
    }
    stbi_image_free(src);

    if (keyMode == 0) {
        apply_green_screen_key(out, ow, oh, keyTol);
    } else if (keyMode == 1) {
        apply_border_flood_key(out, ow, oh, keyTol);
    }

    *w = ow;
    *h = oh;
    return out;
}
