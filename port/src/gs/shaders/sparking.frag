#version 450
// PC only: Dragon Ball: Sparking! ZERO — V5 Ultra-Aggressive Multi-Spike 3D Aura
// Native GPU full-resolution pass (d->native == 7), controlled exclusively by F1 > Effects toggle.
// 6-step 3D volumetric raymarch in world-locked fighter coordinates (camRight, camUp, camFwd, worldUp)
// with 3 aggressive multi-frequency jagged spike layers, high-contrast alpha+additive dual-color anime bands,
// updraft wind ribbons, 4 crackling 3D lightning bolts, and flame-shaped heat refraction.
layout(location = 0) in vec2 vUv;
layout(location = 0) out vec4 outColor;
layout(set = 2, binding = 0) uniform sampler2D srcTex;
layout(set = 2, binding = 1) uniform sampler2D depthTex;
layout(set = 2, binding = 2) uniform sampler2D auxTex;
layout(set = 3, binding = 0) uniform Params {
    vec4 centerRad;  // xy: fighter center UV, zw: screen radius (rx, ry) scaled by ignScale
    vec4 feetHead;   // xy: fighter feet UV, z: feetDepthNorm, w: fighterDepthNorm
    vec4 colCore;    // rgb: Sparking! ZERO primary aura colour, a: overall alpha (with exponential ignition)
    vec4 colEdge;    // rgb: Sparking! ZERO high-contrast deep outer colour, a: ignScale (0.22..1.10)
    vec4 colSpark;   // rgb: Sparking! ZERO spark & lightning colour, a: spark/electric weight
    vec4 state;      // x: host timeSec, y: chargeLevel (0..1), z: burstAmount (0..1), w: user intensity
    vec4 cfg;        // x: distortStrength, y: lightningStrength, z: aspectX, w: ignWave (0..1)
    vec4 scissorUv;  // xy: min scissor UV, zw: max scissor UV (split-screen safe clamp)
    vec4 camRight;   // xyz: world-space camera right vector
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

float cylNoise(vec3 pos, float freqA, float freqY, float scrollY) {
    float ang = atan(pos.z, pos.x);
    vec2 ring = vec2(cos(ang), sin(ang)) * freqA;
    float n1 = vnoise(vec2(ring.x + pos.z * 0.35, pos.y * freqY - scrollY));
    float n2 = vnoise(vec2(ring.y - pos.x * 0.35 + 11.7, pos.y * freqY * 1.12 - scrollY * 1.08));
    return (n1 + n2) * 0.5;
}

// 3 aggressive multi-frequency jagged spike layers for maximum Sparking! ZERO fury
float flameSpears(vec3 pos, float scrollY) {
    float w1 = cylNoise(pos, 3.2, 0.72, scrollY * 0.90) - 0.5;
    vec3 wp = pos + vec3(w1 * 0.38, 0.0, -w1 * 0.38);
    float f1 = 1.0 - abs(cylNoise(wp, 5.5,  0.58, scrollY) * 2.0 - 1.0);
    float f2 = 1.0 - abs(cylNoise(wp, 11.5, 0.95, scrollY * 1.38) * 2.0 - 1.0);
    float f3 = 1.0 - abs(cylNoise(wp, 19.0, 1.45, scrollY * 1.75) * 2.0 - 1.0);
    return f1 * f1 * 0.48 + f2 * f2 * 0.34 + f3 * f3 * 0.24;
}

float auraSpineR(float y) {
    float base = smoothstep(-0.92, -0.35, y);
    float crown = mix(1.0, 0.20, smoothstep(0.05, 1.62, y));
    return (0.18 + 0.74 * base) * crown;
}

float evalSparkingFlame3D(vec3 P, float t, float riseSpeed) {
    float profR = auraSpineR(P.y);
    float rXZ = length(P.xz);
    float radial = rXZ / max(profR, 0.06);
    float botEnv = smoothstep(-0.96, -0.50, P.y);
    float topEnv = 1.0 - smoothstep(0.60, 1.78, P.y);
    float vertEnv = botEnv * topEnv;
    if (vertEnv <= 0.01) {
        return 0.0;
    }
    float spears = flameSpears(P, t * riseSpeed);
    float spikeLift = mix(0.68, 1.38, smoothstep(-0.35, 0.95, P.y));
    float d = (0.94 - radial) * vertEnv + (spears - 0.36) * spikeLift * vertEnv;
    return max(0.0, d);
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
    float aspectX = max(p.cfg.z, 0.5);
    float t = p.state.x;
    float charge = clamp(p.state.y, 0.0, 1.0);
    float burst = clamp(p.state.z, 0.0, 1.0);
    float intensity = p.state.w;

    vec2 rel = (vUv - center) / rad;
    if (abs(rel.x) > 2.8 || abs(rel.y) > 3.0) {
        outColor = vec4(baseCol, 1.0);
        return;
    }

    // 3D Depth Occlusion: PS2 depth grows toward camera (0 = sky, larger = nearer)
    float sceneDepth = texture(depthTex, vUv).r;
    float fighterDepth = p.feetHead.w;
    float fgOccluded = smoothstep(fighterDepth + 0.030, fighterDepth + 0.080, sceneDepth);
    float vis = 1.0 - fgOccluded;
    if (vis <= 0.005) {
        outColor = vec4(baseCol, 1.0);
        return;
    }

    // ---- Build True 3D World-Locked Local Frame around Fighter Spine ----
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

    // 3D Ray through this pixel in fighter-local 3D space (+Y up along fighter spine)
    vec3 rayOffset = lR * rel.x + lU * (-rel.y);
    vec3 rd = lF;
    vec3 ro = rayOffset - rd * 3.8;

    // Invisible tall raymarch clipping volume (NEVER drawn as a sphere!)
    vec3 boundScale = vec3(1.65, 2.25, 1.65);
    vec3 roS = ro / boundScale;
    vec3 rdS = rd / boundScale;
    float A = dot(rdS, rdS);
    float B = dot(roS, rdS);
    float C = dot(roS, roS) - 1.0;
    float disc = B * B - A * C;

    vec2 uvMin = p.scissorUv.xy + vec2(0.001, 0.001);
    vec2 uvMax = p.scissorUv.zw - vec2(0.001, 0.001);

    // ---- Silhouette-Hugging Incandescent Body Rim (auxTex) ----
    float auxC = texture(auxTex, vUv).r;
    float nearDepth = 1.0 - smoothstep(0.045, 0.12, abs(sceneDepth - fighterDepth));
    float onFighter = step(0.015, auxC) * nearDepth;
    vec2 pxStep = vec2(1.0 / (1024.0 * aspectX), 1.0 / 1024.0) * 3.2;
    float auxMax = 0.0;
    float auxMin = 1.0;
    for (int i = 0; i < 8; i++) {
        float ang = float(i) * 0.78539816;
        vec2 d = vec2(cos(ang), sin(ang)) * pxStep;
        vec2 sUv = clamp(vUv + d, uvMin, uvMax);
        float sAux = step(0.015, texture(auxTex, sUv).r);
        float sDep = 1.0 - smoothstep(0.045, 0.12, abs(texture(depthTex, sUv).r - fighterDepth));
        float s = sAux * sDep;
        auxMax = max(auxMax, s);
        auxMin = min(auxMin, s);
    }
    float innerRim = onFighter * (1.0 - auxMin);
    float outerRim = (1.0 - onFighter) * auxMax;
    float bodyCut = mix(1.0, 0.14, onFighter * (1.0 - innerRim));
    vec3 colWhite = mix(vec3(1.0, 1.0, 1.0), p.colCore.rgb, 0.10);

    vec3 sceneCol = baseCol;
    vec3 addFx = vec3(0.0);

    if (disc > 0.0) {
        float sDisc = sqrt(disc);
        float tNear = (-B - sDisc) / A;
        float tFar  = (-B + sDisc) / A;
        float riseSpeed = 5.4 + charge * 3.0 + burst * 2.5;
        float maxD = 0.0;
        float sumD = 0.0;
        vec3 bestP = ro + rd * ((tNear + tFar) * 0.5);

        for (int s = 0; s < 6; s++) {
            float frac = (float(s) + 0.5) / 6.0;
            vec3 P = ro + rd * mix(tNear, tFar, frac);
            float d = evalSparkingFlame3D(P, t, riseSpeed);
            if (d > maxD) {
                maxD = d;
                bestP = P;
            }
            sumD += d;
        }
        float dVol = max(maxD, sumD * 0.28);

        // ---- Flame-Shaped Heat-Wave Air Refraction ----
        if (p.cfg.x > 0.01 && dVol > 0.05) {
            float heatMask = smoothstep(0.05, 0.35, dVol) * vis * (1.0 - onFighter * 0.7);
            float n1 = cylNoise(bestP, 3.2, 1.8, t * 4.8) - 0.5;
            float n2 = cylNoise(bestP + vec3(0.3, 0.2, -0.3), 3.2, 1.8, t * 4.8) - 0.5;
            vec2 off = vec2(n1, n2) * 0.0085 * heatMask * p.cfg.x * (0.65 + 0.55 * charge + burst * 0.6);
            vec2 refrUv = clamp(vUv + off, uvMin, uvMax);
            if (texture(depthTex, refrUv).r <= fighterDepth + 0.042) {
                sceneCol = texture(srcTex, refrUv).rgb;
            }
        }

        // ---- HIGH-CONTRAST DUAL-COLOR ANIME BANDS (alpha-blended outer edge + incandescent core) ----
        float bandOuter = smoothstep(0.24, 0.28, dVol);
        float bandMid   = smoothstep(0.46, 0.51, dVol);
        float bandCore  = smoothstep(0.76, 0.83, dVol);
        float celInk    = smoothstep(0.37, 0.40, dVol) * (1.0 - smoothstep(0.42, 0.45, dVol));

        vec3 celCol = p.colEdge.rgb;
        celCol = mix(celCol, p.colCore.rgb, bandMid);
        celCol = mix(celCol, colWhite, bandCore * 0.92);
        celCol = mix(celCol, p.colEdge.rgb * 0.18, celInk * 0.72);

        float flameAlpha = bandOuter * 0.86 * bodyCut * alphaIn * vis;
        sceneCol = mix(sceneCol, celCol, flameAlpha);
        addFx += (p.colCore.rgb * bandMid * 0.42 + colWhite * bandCore * 0.62) * bodyCut;

        // ---- Aggressive Vertical Updraft Ki Wind Ribbons ----
        vec3 Pw = ro + rd * mix(tNear, tFar, 0.28);
        float rW = length(Pw.xz);
        float angW = atan(Pw.z, Pw.x);
        float windBand = exp(-abs(rW - (auraSpineR(Pw.y) * 1.24)) * 6.0)
                       * smoothstep(-0.85, -0.20, Pw.y)
                       * (1.0 - smoothstep(0.75, 1.72, Pw.y));
        float streak = pow(max(0.0, cylNoise(Pw, 12.0, 0.42, t * 9.0)), 3.6);
        addFx += mix(p.colCore.rgb, colWhite, 0.45) * windBand * streak * 2.8 * (1.0 - onFighter * 0.85);

        // ---- 4 High-Voltage Razor-Sharp 3D Lightning Bolts ----
        float boltStr = p.cfg.y * (0.35 + 0.75 * charge + burst * 0.85) * p.colSpark.a;
        if (boltStr > 0.02) {
            float y3D = bestP.y;
            float ang3D = atan(bestP.z, bestP.x);
            float boltTime = floor(t * 18.0);
            vec3 boltCol = vec3(0.0);
            for (int b = 0; b < 4; b++) {
                float fb = float(b);
                float seed = boltTime + fb * 19.37;
                float targetAng = (hash21(vec2(seed, 3.1)) - 0.5) * 6.28318;
                float da = abs(atan(sin(ang3D - targetAng), cos(ang3D - targetAng)));
                float jag = (vnoise(vec2(y3D * 15.0 + fb * 7.0, seed * 0.7)) - 0.5) * 0.40;
                float arcLine = exp(-abs(da + jag) * 46.0) * smoothstep(0.12, 0.40, dVol);
                float flash = step(0.32, hash21(vec2(seed, fb + 7.1)));
                boltCol += mix(p.colSpark.rgb, vec3(1.0, 1.0, 1.0), 0.55) * arcLine * 1.8 * flash;
            }
            addFx += boltCol * boltStr * mix(1.0, 0.25, onFighter);
        }

        // ---- Rising High-Speed Ki Embers ----
        vec2 spUv = vec2(angW * 5.2, Pw.y * 3.0 - t * 7.2);
        vec2 spId = floor(spUv);
        vec2 spF = fract(spUv) - 0.5;
        if (hash21(spId) > 0.68) {
            vec2 off = vec2(hash21(spId + 11.3) - 0.5, hash21(spId + 27.9) - 0.5) * 0.55;
            vec2 d = (spF - off) * vec2(6.5, 1.05);
            float sp = exp(-dot(d, d) * 18.0) * smoothstep(-0.85, -0.25, Pw.y) * smoothstep(1.50, 0.50, rW);
            addFx += mix(p.colSpark.rgb, vec3(1.0, 1.0, 1.0), 0.55) * sp * 1.9;
        }
    }

    // ---- Strict Ground-Contact Shockwave Rings (ONLY on real floor touching feet, NEVER in mid-air) ----
    float feetDepth = p.feetHead.z;
    float onFloorNearFeet = (1.0 - smoothstep(0.008, 0.024, abs(sceneDepth - feetDepth)))
                          * smoothstep(0.06, 0.16, sceneDepth)
                          * (1.0 - onFighter);
    if (onFloorNearFeet > 0.01) {
        float pitchScale = clamp(abs(dot(cF, U)) * 0.85 + 0.22, 0.22, 0.95);
        vec2 gRel = (vUv - p.feetHead.xy) / vec2(rad.x * 1.40, max(rad.x * 1.40 * pitchScale * aspectX * 0.48, 0.012));
        float gDist = length(gRel);
        float wp1 = fract(t * 2.4);
        float wp2 = fract(t * 2.4 + 0.5);
        float gRing = exp(-abs(gDist - wp1 * 1.30) * 18.0) * (1.0 - wp1)
                    + exp(-abs(gDist - wp2 * 1.30) * 18.0) * (1.0 - wp2);
        addFx += (mix(p.colCore.rgb, colWhite, 0.35) * gRing * 1.15 + p.colEdge.rgb * exp(-gDist * gDist * 2.4) * 0.45)
               * onFloorNearFeet * (0.55 + 0.65 * charge + burst * 0.8);
    }

    // ---- Incandescent Fighter Silhouette Rim ----
    addFx += mix(p.colCore.rgb, vec3(1.0, 1.0, 1.0), 0.55) * (innerRim * 1.25 + outerRim * 0.90);

    vec3 finalCol = sceneCol + addFx * intensity * alphaIn * vis;
    finalCol = finalCol / (1.0 + max(vec3(0.0, 0.0, 0.0), finalCol - 0.90) * 0.45);
    outColor = vec4(clamp(finalCol, 0.0, 1.0), 1.0);
}
