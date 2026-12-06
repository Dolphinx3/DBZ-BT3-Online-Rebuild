#version 450
// PC only: Dragon Ball: Sparking! ZERO — V6 Feet-Anchored 2x Multi-Spike 3D Ki Charge Aura
// Native GPU full-resolution pass (d->native == 7), controlled exclusively by F1 > Effects toggle.
// 10-step uniform smooth 3D volumetric raymarch in world-locked fighter coordinates (camRight, camUp, camFwd, worldUp):
// - Singularity-free XZ coordinates (zero polar pinch / zero detached floating diamonds at crown apex)
// - Monotonically connected towering multi-horn flame crown & aggressive upward-flaring side blades
// - Balanced 3-band high-contrast anime cel shading + dark-ink vertical brushstroke crevices
// - Continuous smooth-surface 3D zigzag lightning bolts + ultra-thin updraft speed-lines
// - Relative PS2 depth occlusion & strict ground-contact shockwave rings (zero floating ring in mid-air)
// - Jagged exponential ignition surge pulse & MAX Power radial anime impact rays
layout(location = 0) in vec2 vUv;
layout(location = 0) out vec4 outColor;
layout(set = 2, binding = 0) uniform sampler2D srcTex;
layout(set = 2, binding = 1) uniform sampler2D depthTex;
layout(set = 2, binding = 2) uniform sampler2D auxTex;
layout(set = 3, binding = 0) uniform Params {
    vec4 centerRad;  // xy: feet-anchored aura center UV, zw: aspect-compensated screen radius (rx, ry)
    vec4 feetHead;   // xy: fighter feet UV, z: feetDepthNorm, w: fighterDepthNorm
    vec4 colCore;    // rgb: Sparking! ZERO primary aura colour, a: overall alpha (with exponential ignition)
    vec4 colEdge;    // rgb: Sparking! ZERO high-contrast deep outer colour, a: ignScale (0.22..1.10)
    vec4 colSpark;   // rgb: Sparking! ZERO spark & lightning colour, a: spark/electric weight
    vec4 state;      // x: monotonic scrollY phase, y: chargeLevel (0..1), z: burstAmount (0..1), w: user intensity
    vec4 cfg;        // x: distortStrength, y: lightningStrength, z: aspectX, w: ignWave (0..1)
    vec4 scissorUv;  // xy: min scissor UV, zw: max scissor UV (split-screen safe clamp)
    vec4 camRight;   // xyz: world-space camera right vector, w: monotonic ageSec since charge start
    vec4 camUp;      // xyz: world-space camera up vector (aligned with worldUp)
    vec4 camFwd;     // xyz: world-space camera forward vector
    vec4 worldUp;    // xyz: fighter world-space up axis (head - feet)
} p;

float hash21(vec2 q) {
    q = fract(q * vec2(123.34, 456.21));
    q += dot(q, q + 45.32);
    return fract(q.x * q.y);
}

float vnoise(vec2 q) {
    vec2 i = floor(q);
    vec2 f = fract(q);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float smax(float a, float b, float k) {
    float h = max(k - abs(a - b), 0.0) / k;
    return max(a, b) + h * h * k * 0.25;
}

// Singularity-free 3D XZ direction (Cartesian near axis r -> 0, unit circle outside -> zero apex pinch)
vec2 safeDirXZ(vec2 xz, float r) {
    return xz / sqrt(r * r + 0.14);
}

// World-locked cylindrical 3D value noise with singularity-free XZ coordinates
float cylNoise(vec3 pos, float freqA, float freqY, float scrollY) {
    float r = length(pos.xz);
    vec2 ring = safeDirXZ(pos.xz, r) * freqA;
    float n1 = vnoise(vec2(ring.x + pos.z * 0.45, pos.y * freqY - scrollY));
    float n2 = vnoise(vec2(ring.y - pos.x * 0.45 + 11.7, pos.y * freqY * 1.13 - scrollY * 1.07));
    return (n1 + n2) * 0.5;
}

// Sharp angular ridge (0..1) scrolling vertically like howling anime flame blades
float dirRidge(vec2 dir, float freqA, float yTerm, float seed) {
    vec2 ring = dir * freqA;
    float a = vnoise(vec2(ring.x + seed, yTerm));
    float b = vnoise(vec2(ring.y - seed * 0.7 + 7.3, yTerm * 1.09 + 3.1));
    return 1.0 - abs((a + b) - 1.0);
}

// Multi-pronged towering razor-sharp crown height — fast whipping anime spears (zero apex whiskers)
float crownHeight(vec2 xz, float r, float scrollY, float t) {
    vec2 sdir = xz / sqrt(r * r + 0.15);
    float h1 = pow(dirRidge(sdir, 4.2, -scrollY * 0.58, 1.4), 1.65);
    float h2 = pow(dirRidge(sdir, 8.2, -scrollY * 0.92, 9.2), 1.95);
    float h3 = pow(dirRidge(sdir, 13.5, -scrollY * 1.25, 21.7), 2.25) * smoothstep(0.16, 0.48, r);
    float crest = 0.28 * exp(-r * r * 2.1);
    float whip = 0.06 * sin(t * 42.0 + r * 5.0);
    return 0.52 + crest + h1 * 0.62 + h2 * 0.42 + h3 * 0.24 + whip;
}

// 3 aggressive high-velocity upward-sweeping flame blade layers carving deep razor notches
float flameBlades(vec3 pos, float scrollY) {
    float r = length(pos.xz);
    vec2 sdir = safeDirXZ(pos.xz, r);
    float sw = (cylNoise(pos, 2.9, 0.58, scrollY * 1.15) - 0.5) * 0.46;
    float cs = cos(sw);
    float sn = sin(sw);
    vec2 dW = vec2(sdir.x * cs - sdir.y * sn, sdir.x * sn + sdir.y * cs);
    float f1 = pow(dirRidge(dW, 5.2,  pos.y * 0.52 - scrollY * 1.18, 2.3), 1.65);
    float f2 = pow(dirRidge(dW, 10.6, pos.y * 0.88 - scrollY * 1.62, 13.1), 1.90);
    float f3 = pow(dirRidge(dW, 17.5, pos.y * 1.25 - scrollY * 2.10, 29.4), 2.15) * smoothstep(0.15, 0.44, r);
    return f1 * 0.56 + f2 * 0.38 + f3 * 0.28;
}

// Tall heroic Sparking! ZERO flame pillar silhouette:
// Full rounded power base cradling boots firmly (y = -0.92), fierce jagged torso/shoulders,
// towering sharp multi-horn flame crown roaring straight up.
float auraSpineR(float yNorm) {
    float base = smoothstep(-0.94, -0.44, yNorm);
    float flare = 1.0 + 0.16 * exp(-pow((yNorm + 0.08) * 2.2, 2.0));
    float taper = pow(max(0.0, 1.0 - smoothstep(-0.10, 1.06, yNorm)), 0.74);
    return (0.28 + 0.56 * base) * flare * mix(0.12, 1.0, taper);
}

float evalSparkingFlame3D(vec3 P, float scrollY, float t) {
    float rXZ = length(P.xz);
    float roar = 1.0 + 0.048 * sin(t * 44.0) + 0.026 * sin(t * 71.0);
    float topH = crownHeight(P.xz, rXZ, scrollY, t) * roar;
    float yNorm = P.y < 0.0 ? P.y : (P.y / max(topH, 0.46));
    float botEnv = smoothstep(-0.95, -0.56, P.y);
    float topEnv = 1.0 - smoothstep(0.42, 1.05, yNorm);
    float vertEnv = botEnv * topEnv;
    if (vertEnv <= 0.004) {
        return 0.0;
    }

    float blades = flameBlades(P, scrollY);
    float spikeAmt = mix(0.58, 1.16, smoothstep(-0.56, 0.54, yNorm)) * (1.0 - 0.22 * smoothstep(0.78, 1.05, yNorm));
    float wingR = auraSpineR(yNorm) * clamp(0.54 + (blades - 0.20) * 1.24 * spikeAmt, 0.22, 1.56) * roar;
    float radial = rXZ / max(wingR, 0.052);

    vec2 sdir = safeDirXZ(P.xz, rXZ);
    float flankRidge = pow(dirRidge(sdir, 7.8, (P.y + 0.30) * 0.36 - scrollY * 0.95, 41.0), 2.45);
    float flankH = 0.40 + flankRidge * 0.84;
    float flankEnv = botEnv * (1.0 - smoothstep(flankH - 0.22, flankH + 0.12, P.y));
    float flankR = auraSpineR(yNorm) * (0.86 + flankRidge * 0.56 * smoothstep(-0.66, 0.16, P.y) *
                   (1.0 - smoothstep(flankH - 0.28, flankH + 0.14, P.y)));
    float dMain = (1.0 - radial) * (0.66 + 0.48 * blades) * vertEnv;
    float dFlank = (1.0 - rXZ / max(flankR, 0.058)) * flankEnv * smoothstep(1.36, 0.82, radial) * 0.78;
    float d = smax(max(0.0, dMain), max(0.0, dFlank), 0.075);
    return max(0.0, d * 1.52);
}

// Piecewise-linear zigzag displacement for crisp anime lightning bolts
float zigzag(float x) {
    return abs(fract(x) * 2.0 - 1.0) - 0.5;
}

void main() {
    vec3 baseCol = texture(srcTex, vUv).rgb;
    float alphaIn = p.colCore.a;
    if (alphaIn <= 0.004) {
        outColor = vec4(baseCol, 1.0);
        return;
    }

    vec2 center = p.centerRad.xy;
    vec2 rad = max(p.centerRad.zw, vec2(0.012, 0.020));
    float aspectX = max(p.cfg.z, 0.35);
    float scrollY = p.state.x;
    float t = p.camRight.w;
    float charge = clamp(p.state.y, 0.0, 1.0);
    float burst = clamp(p.state.z, 0.0, 1.0);
    float intensity = p.state.w;
    float ignWave = p.cfg.w;

    vec2 rel = (vUv - center) / rad;
    if (abs(rel.x) > 2.7 || abs(rel.y) > 2.7) {
        outColor = vec4(baseCol, 1.0);
        return;
    }

    // Relative PS2 1/z Depth Occlusion (accurate for both close-up P1 and far-away opponent across 24-bit Z)
    float sceneDepth = texture(depthTex, vUv).r;
    float fighterDepth = max(p.feetHead.z, p.feetHead.w);
    float depthDenom = max(fighterDepth, 0.0004);
    float relFg = (sceneDepth - fighterDepth) / depthDenom;
    float vis = 1.0 - smoothstep(0.18, 0.45, relFg);
    if (vis <= 0.005) {
        outColor = vec4(baseCol, 1.0);
        return;
    }

    // World-locked orthonormal fighter frame so orbiting the camera revolves around real 3D spikes
    vec3 U = normalize(p.worldUp.xyz);
    vec3 refAxis = abs(U.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
    vec3 Wx = normalize(cross(refAxis, U));
    vec3 Wz = cross(U, Wx);

    vec3 cR = normalize(p.camRight.xyz);
    vec3 cU = normalize(p.camUp.xyz);
    vec3 cF = normalize(p.camFwd.xyz);

    vec3 lR = vec3(dot(cR, Wx), dot(cR, U), dot(cR, Wz));
    vec3 lU = vec3(dot(cU, Wx), dot(cU, U), dot(cU, Wz));
    vec3 lF = normalize(vec3(dot(cF, Wx), dot(cF, U), dot(cF, Wz)));

    vec3 rayOffset = lR * rel.x + lU * (-rel.y);
    vec3 rd = lF;
    vec3 ro = rayOffset - rd * 3.8;

    vec3 boundScale = vec3(1.75, 1.95, 1.75);
    vec3 roS = ro / boundScale;
    vec3 rdS = rd / boundScale;
    float A = dot(rdS, rdS);
    float B = dot(roS, rdS);
    float C = dot(roS, roS) - 1.0;
    float disc = B * B - A * C;

    // Split-screen safe UV clamp bounds
    vec2 scMin = p.scissorUv.xy + vec2(0.0005);
    vec2 scMax = max(scMin, p.scissorUv.zw - vec2(0.0005));

    // Fighter silhouette mask from preserved sAuxCopy (see outline.frag):
    // BT3 encodes pixel object IDs 0..255 in auxTex.r: id == 255 (0xFF) is stage/sky ("nothing");
    // id < 255 (0..243 opaque fighter parts, 244..254 see-through fighter) is a character pixel!
    int auxId = int(texture(auxTex, vUv).r * 255.0 + 0.5);
    float nearDepth = 1.0 - smoothstep(0.18, 0.48, abs(sceneDepth - fighterDepth) / depthDenom);
    float onFighter = (auxId < 255 ? 1.0 : 0.0) * nearDepth;
    float rimScale = clamp(rad.y * 3.8, 0.42, 1.0);
    vec2 pxStep = vec2(1.0 / (1024.0 * aspectX), 1.0 / 1024.0) * (2.6 * rimScale);
    float auxMax = 0.0;
    float auxMin = 1.0;
    for (int i = 0; i < 8; i++) {
        float ang = float(i) * 0.78539816;
        vec2 sUv = clamp(vUv + vec2(cos(ang), sin(ang)) * pxStep, scMin, scMax);
        float sDepth = texture(depthTex, sUv).r;
        float sNear = step(abs(sDepth - fighterDepth) / depthDenom, 0.48);
        int sId = int(texture(auxTex, sUv).r * 255.0 + 0.5);
        float s = (sId < 255 ? 1.0 : 0.0) * sNear;
        auxMax = max(auxMax, s);
        auxMin = min(auxMin, s);
    }
    float innerRim = onFighter * (1.0 - auxMin);
    float outerRim = (1.0 - onFighter) * auxMax;
    // Background aura stays BEHIND the fighter silhouette; only a light translucent front veil crosses the body
    float bgCut = 1.0 - onFighter;

    // Smart inner core tint: blazing golden-yellow core for Crimson/SSJ4 (red core + yellow spark)
    float warmYellowSpark = smoothstep(0.75, 0.92, p.colSpark.r) *
                            smoothstep(0.65, 0.85, p.colSpark.g) *
                            (1.0 - smoothstep(0.25, 0.45, p.colSpark.b));
    float redCore = smoothstep(0.70, 0.92, p.colCore.r) * (1.0 - smoothstep(0.28, 0.50, p.colCore.g));
    vec3 colInner = mix(mix(vec3(1.0), p.colCore.rgb, 0.14),
                        mix(vec3(1.0, 0.98, 0.78), p.colSpark.rgb, 0.76),
                        warmYellowSpark * redCore);
    float edgeLuma = dot(p.colEdge.rgb, vec3(0.299, 0.587, 0.114));
    float isDarkInk = 1.0 - smoothstep(0.06, 0.18, edgeLuma);

    vec3 sceneCol = baseCol;
    vec3 addFx = vec3(0.0);

    if (disc > 0.0) {
        float sDisc = sqrt(disc);
        float tNear = (-B - sDisc) / A;
        float tFar  = (-B + sDisc) / A;
        // 10-step uniform smooth 3D raymarch using monotonic scrollY phase (zero jumps as Ki level rises)
        float maxD = 0.0;
        float sumD = 0.0;
        float wSum = 0.0001;
        vec3 bestP = vec3(0.0);
        for (int s = 0; s < 10; s++) {
            float frac = (float(s) + 0.5) / 10.0;
            vec3 P = ro + rd * mix(tNear, tFar, frac);
            float d = evalSparkingFlame3D(P, scrollY, t);
            maxD = smax(maxD, d, 0.048);
            float w = d * d * d;
            bestP += P * w;
            wSum += w;
            sumD += d;
        }
        bestP = wSum > 0.0002 ? (bestP / wSum) : (ro + rd * ((tNear + tFar) * 0.5));
        float dVol = max(maxD * 0.92, sumD * 0.19);

        // High-speed boiling flame heat-wave air refraction (never blurs fighter body itself)
        if (p.cfg.x > 0.01 && dVol > 0.06 && onFighter < 0.5) {
            float heatMask = smoothstep(0.06, 0.34, dVol) * vis;
            float n1 = cylNoise(bestP, 3.2, 1.5, scrollY * 0.72) - 0.5;
            float n2 = cylNoise(bestP + vec3(0.3, 0.2, -0.3), 3.2, 1.5, scrollY * 0.72) - 0.5;
            vec2 off = vec2(n1, n2) * 0.0075 * heatMask * p.cfg.x;
            vec2 rUv = clamp(vUv + off, scMin, scMax);
            if ((texture(depthTex, rUv).r - fighterDepth) / depthDenom < 0.22) {
                sceneCol = texture(srcTex, rUv).rgb;
            }
        }

        // ---- Translucent 3-Band High-Contrast Sparking! ZERO Anime Cel Flames ----
        float bandOuter = smoothstep(0.16, 0.19, dVol);
        float bandMid   = smoothstep(0.37, 0.41, dVol);
        float coreTongue = cylNoise(bestP, 7.2, 0.72, scrollY * 1.25);
        float coreField = dVol * (1.04 - 0.52 * smoothstep(-0.58, 0.78, bestP.y)) + (coreTongue - 0.48) * 0.34;
        float bandCore  = smoothstep(0.71, 0.76, coreField) * bandMid;

        // Sharper vertical dark-ink brushstroke crevices slashing upward between spikes
        float streakA = 1.0 - abs(cylNoise(bestP, 7.6, 0.56, scrollY * 1.18) * 2.0 - 1.0);
        float streakB = 1.0 - abs(cylNoise(bestP, 13.8, 0.82, scrollY * 1.48) * 2.0 - 1.0);
        float inkRim  = smoothstep(0.32, 0.35, dVol) * (1.0 - smoothstep(0.38, 0.41, dVol));
        float inkSlash = bandMid * (1.0 - bandCore * 0.88) * smoothstep(0.73, 0.85, streakA * 0.65 + streakB * 0.45);
        float celInk = clamp(inkRim * 0.82 + inkSlash * mix(0.56, 0.76, isDarkInk), 0.0, 1.0);

        vec3 celCol = p.colEdge.rgb;
        celCol = mix(celCol, p.colCore.rgb, bandMid);
        celCol = mix(celCol, colInner, bandCore * mix(0.88, 0.84, isDarkInk));
        celCol = mix(celCol, p.colEdge.rgb * mix(0.24, 0.04, isDarkInk), celInk * mix(0.74, 0.90, isDarkInk));

        // Authentic luminous translucency: crisp dark outer edge (~0.66), translucent vivid mid (~0.46),
        // glowing translucent core (~0.50) so stage AND overlapping characters remain readable!
        float bandOpacity = mix(mix(0.66, 0.78, isDarkInk), mix(0.46, 0.54, isDarkInk), bandMid);
        bandOpacity = mix(bandOpacity, mix(0.52, 0.56, isDarkInk), bandCore);
        bandOpacity = max(bandOpacity, celInk * mix(0.58, 0.78, isDarkInk));

        // Behind/around fighter: translucent fiery barrier; on fighter: completely clear + delicate wispy front Ki veil
        float outerHalo = smoothstep(0.05, 0.18, dVol) * (1.0 - bandOuter) * mix(0.26, 0.05, isDarkInk) * bgCut;
        addFx += mix(p.colEdge.rgb, p.colCore.rgb, 0.42) * outerHalo;

        float flameAlpha = bandOuter * bandOpacity * bgCut * alphaIn * vis;
        sceneCol = mix(sceneCol, celCol, flameAlpha);

        // Delicate translucent front energy wisps crossing over fighter so they sit *inside* 3D Ki yet stay crystal clear
        if (onFighter > 0.5 && bandOuter > 0.05) {
            float frontWisp = pow(max(0.0, streakA * 0.65 + streakB * 0.35), 3.6);
            float veilA = (0.045 + frontWisp * 0.13) * bandOuter * alphaIn * vis;
            sceneCol = mix(sceneCol, mix(p.colCore.rgb, colInner, frontWisp * 0.55), veilA);
        }

        float flicker = 0.94 + 0.12 * sin(t * 52.0);
        float bloomMul = mix(1.0, 0.22, isDarkInk) * flicker;
        addFx += (p.colCore.rgb * bandMid * 0.17 * bloomMul + colInner * bandCore * 0.32 * bloomMul) * bgCut;

        // ---- Supersonic Ultra-Thin Updraft Anime Energy Speed-Lines ----
        vec3 Pw = ro + rd * mix(tNear, tFar, 0.22);
        float rW = length(Pw.xz);
        float angW = atan(Pw.z, Pw.x);
        vec2 wDir = rW > 0.001 ? (Pw.xz / rW) : vec2(1.0, 0.0);
        float faceFade = smoothstep(0.18, 0.62, abs(dot(wDir, normalize(vec2(lF.x, lF.z) + vec2(0.0001)))));
        float wBand = smoothstep(-0.82, -0.25, Pw.y) * (1.0 - smoothstep(0.62, 1.22, Pw.y)) * smoothstep(0.24, 0.58, rW);
        float linePat = pow(max(0.0, dirRidge(wDir, 17.5, Pw.y * 0.24 - t * 23.0, 5.7)), 13.0);
        float lineMask = smoothstep(0.06, 0.30, dVol) * (1.0 - bandCore) * faceFade;
        addFx += mix(p.colSpark.rgb, vec3(1.0), 0.48) * wBand * linePat * lineMask * 1.10 * bloomMul * (1.0 - onFighter * 0.92);

        // ---- 5 Rapid-Strobe 30Hz Continuous Smooth-Surface 3D Zigzag Lightning Bolts ----
        if (p.cfg.y > 0.01) {
            vec3 boltScale = vec3(1.20, 1.40, 1.20);
            vec3 rOb = ro / boltScale;
            vec3 rDb = rd / boltScale;
            float bA = dot(rDb, rDb);
            float bB = dot(rOb, rDb);
            float bC = dot(rOb, rOb) - 1.0;
            float bDisc = bB * bB - bA * bC;
            if (bDisc > 0.0) {
                vec3 Pb = ro + rd * ((-bB - sqrt(bDisc)) / bA);
                float yB = Pb.y;
                float angB = atan(Pb.z, Pb.x);
                float boltMask = smoothstep(-0.84, -0.35, yB) *
                                 (1.0 - smoothstep(0.74, 1.22, yB)) *
                                 smoothstep(0.20, 0.52, length(Pb.xz));
                float boltTime = floor(t * 30.0);
                vec3 boltCol = vec3(0.0);
                for (int b = 0; b < 5; b++) {
                    float fb = float(b);
                    float seed = boltTime + fb * 23.17;
                    float baseAng = (hash21(vec2(seed, 3.1)) - 0.5) * 6.28318;
                    float drift = (yB + 0.45) * (hash21(vec2(seed, 8.7)) - 0.5) * 1.55;
                    float zig = zigzag(yB * 4.4 + hash21(vec2(seed, 1.3)) * 5.0) * 0.31 +
                                zigzag(yB * 12.0 + fb * 2.1 + seed * 0.3) * 0.13;
                    float diffA = angB - (baseAng + drift + zig);
                    float da = abs(atan(sin(diffA), cos(diffA)));
                    float bCore = exp(-da * 160.0);
                    float bGlow = exp(-da * 40.0) * 0.62;
                    float segY = smoothstep(0.0, 0.14,
                                            hash21(vec2(seed, fb + 4.0)) -
                                            abs(yB - (hash21(vec2(seed, fb + 9.0)) - 0.35) * 0.85) * 0.58);
                    float flash = step(0.24, hash21(vec2(seed, fb + 7.1)));
                    boltCol += (vec3(1.0) * bCore + p.colSpark.rgb * bGlow) * segY * flash;
                }
                addFx += boltCol * boltMask * p.cfg.y * p.colSpark.a *
                         (0.74 + 0.78 * charge + burst) * mix(1.0, 0.30, onFighter);
            }
        }

        // ---- Hyper-Speed Rising Ki Embers (clamped below crown cap -> zero top-cap arc) ----
        vec2 spUv = vec2(angW * 6.8, Pw.y * 2.6 - t * 21.0);
        vec2 spId = floor(spUv);
        vec2 spF = fract(spUv) - 0.5;
        float spEnv = smoothstep(-0.84, -0.25, Pw.y) * (1.0 - smoothstep(0.68, 1.15, Pw.y)) *
                      smoothstep(0.32, 0.68, rW) * smoothstep(1.55, 0.65, rW);
        if (spEnv > 0.01 && hash21(spId) > 0.66) {
            vec2 off = vec2(hash21(spId + 11.3) - 0.5, hash21(spId + 27.9) - 0.5) * 0.52;
            vec2 dSp = (spF - off) * vec2(8.5, 0.75);
            float sp = exp(-dot(dSp, dSp) * 22.0) * spEnv;
            addFx += mix(p.colSpark.rgb, vec3(1.0), 0.58) * sp * 1.85 * (1.0 - onFighter * 0.85);
        }
    }

    // ---- Jagged Exponential Ignition Surge Pulse (ignWave 0..0.65 — fast kinetic blast) ----
    if (ignWave > 0.01 && ignWave < 0.65) {
        vec2 pRel = rel * vec2(0.88, 0.72);
        float pAng = atan(pRel.y, pRel.x);
        float jag = 0.86 + 0.28 * pow(abs(sin(pAng * 8.0 + t * 24.0)), 1.6) + 0.14 * sin(pAng * 17.0 - t * 32.0);
        float pDist = length(pRel) / jag;
        float waveR = 0.24 + ignWave * 1.85;
        float fade = 1.0 - ignWave / 0.65;
        float ring = exp(-abs(pDist - waveR) * 18.0) * fade * fade * smoothstep(-1.15, -0.55, -rel.y);
        addFx += mix(p.colCore.rgb, vec3(1.0), 0.55) * ring * 1.30 * (1.0 - onFighter * 0.70);
    }

    // ---- MAX Power / Sparking! High-Speed Radial Anime Impact Rays ----
    if (burst > 0.02) {
        vec2 bRel = (vUv - p.feetHead.xy + vec2(0.0, rad.y * 0.42)) / rad;
        float bR = length(bRel);
        float bAng = atan(bRel.y, bRel.x);
        float rays = pow(max(0.0, sin(bAng * 18.0 + t * 28.0) * 0.5 + 0.5), 6.0) +
                     pow(max(0.0, sin(bAng * 28.0 - t * 36.0) * 0.5 + 0.5), 8.0) * 0.65;
        addFx += mix(p.colCore.rgb, vec3(1.0), 0.48) * rays * exp(-bR * 1.05) * burst * 0.68 * (1.0 - onFighter * 0.80);
    }

    // ---- Rapid 3-Wave Ground-Contact Shockwave Rings (relative depth -> works far & near, zero mid-air ring) ----
    float feetDepth = p.feetHead.z;
    float relFloor = abs(sceneDepth - feetDepth) / max(feetDepth, 0.0004);
    float onFloorNearFeet = (1.0 - smoothstep(0.06, 0.24, relFloor)) *
                            smoothstep(0.00008, 0.00035, sceneDepth) *
                            (1.0 - onFighter);
    if (onFloorNearFeet > 0.01) {
        float pitchScale = clamp(abs(dot(cF, U)) * 0.85 + 0.20, 0.20, 0.90);
        vec2 gRel = (vUv - p.feetHead.xy) / vec2(rad.x * 1.22, max(rad.x * 1.22 * pitchScale * aspectX * 0.45, 0.012));
        float gDist = length(gRel);
        float wp1 = fract(t * 5.6);
        float wp2 = fract(t * 5.6 + 0.333);
        float wp3 = fract(t * 5.6 + 0.667);
        float gRing = exp(-abs(gDist - wp1 * 1.40) * 22.0) * (1.0 - wp1) +
                      exp(-abs(gDist - wp2 * 1.40) * 22.0) * (1.0 - wp2) +
                      exp(-abs(gDist - wp3 * 1.40) * 22.0) * (1.0 - wp3);
        addFx += (mix(p.colCore.rgb, vec3(1.0), 0.38) * gRing * 1.05 +
                  p.colEdge.rgb * exp(-gDist * gDist * 2.5) * 0.36) * onFloorNearFeet;
    }

    // ---- Crisp Incandescent Fighter Silhouette Rim (subtle & clean on both P1 and distant P2) ----
    vec3 rimCol = mix(p.colCore.rgb, colInner, 0.50);
    addFx += rimCol * (innerRim * 0.72 + outerRim * 0.52);

    vec3 finalCol = sceneCol + addFx * intensity * alphaIn * vis;
    finalCol = finalCol / (1.0 + max(vec3(0.0), finalCol - 0.94) * 0.40);
    outColor = vec4(clamp(finalCol, 0.0, 1.0), 1.0);
}
