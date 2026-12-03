#version 450
// PC only: Dragon Ball: Sparking! ZERO Ki Charge Barrier & Volumetric Cel-Shaded Aura
// Native GPU full-resolution pass (d->native == 7), controlled exclusively by F1 > Effects toggle.
// Reads:
//   binding 0 (srcTex):   copy of the target colour texture right before this pass (for heat-wave refraction)
//   binding 1 (depthTex): target 3D depth buffer (PS2 convention: 0 = sky/far, larger = closer to camera)
//   binding 2 (auxTex):   target GS alpha / fighter object-ID buffer (for silhouette-hugging incandescent rim)
layout(location = 0) in vec2 vUv;
layout(location = 0) out vec4 outColor;
layout(set = 2, binding = 0) uniform sampler2D srcTex;
layout(set = 2, binding = 1) uniform sampler2D depthTex;
layout(set = 2, binding = 2) uniform sampler2D auxTex;
layout(set = 3, binding = 0) uniform Params {
    vec4 centerRad;  // xy: fighter center UV, zw: barrier radius (rx, ry) in target UV
    vec4 feetHead;   // xy: fighter feet UV, z: fighter head UV y, w: fighter normalized depth (0..1)
    vec4 colCore;    // rgb: inner primary aura colour, a: overall opacity (0..1)
    vec4 colEdge;    // rgb: outer deep flame colour, a: auraType
    vec4 colSpark;   // rgb: electric arc & spark colour, a: spark/electric weight
    vec4 state;      // x: host timeSec, y: chargeLevel (0..1), z: burstAmount (0..1), w: user intensity
    vec4 cfg;        // x: distortStrength, y: lightningStrength, z: aspectX, w: isCharging (1 = barrier, 0 = max aura)
    vec4 scissorUv;  // xy: min scissor UV, zw: max scissor UV (split-screen safe clamp)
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

float fbm(vec2 q) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
        v += a * vnoise(q);
        q = rot * q * 2.05 + vec2(17.1, 31.7);
        a *= 0.5;
    }
    return v;
}

float ridged(vec2 q) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 3; i++) {
        float n = 1.0 - abs(vnoise(q) * 2.0 - 1.0);
        v += a * n * n;
        q = q * 2.15 + vec2(9.2, 13.7);
        a *= 0.48;
    }
    return v;
}

void main() {
    vec3 baseCol = texture(srcTex, vUv).rgb;
    float alphaIn = p.colCore.a;
    if (alphaIn <= 0.005) {
        outColor = vec4(baseCol, 1.0);
        return;
    }

    vec2 center = p.centerRad.xy;
    vec2 rad = max(p.centerRad.zw, vec2(0.012, 0.022));
    float aspectX = max(p.cfg.z, 0.5);
    float t = p.state.x;
    float charge = clamp(p.state.y, 0.0, 1.0);
    float burst = clamp(p.state.z, 0.0, 1.0);
    float intensity = p.state.w;
    float barrierOn = clamp(p.cfg.w, 0.0, 1.0);

    // Quick bounding-box reject outside maximum influence region
    vec2 rel = (vUv - center) / rad;
    if (abs(rel.x) > 3.2 || abs(rel.y) > 2.8) {
        outColor = vec4(baseCol, 1.0);
        return;
    }

    // 3D Depth Occlusion: PS2 depth grows toward camera (0 = sky, larger = nearer)
    float sceneDepth = texture(depthTex, vUv).r;
    float fighterDepth = p.feetHead.w;
    float fgOccluded = smoothstep(fighterDepth + 0.032, fighterDepth + 0.085, sceneDepth);
    float vis = 1.0 - fgOccluded;
    if (vis <= 0.005) {
        outColor = vec4(baseCol, 1.0);
        return;
    }

    // Slightly tapered pressurized egg/bell dome coordinates
    float taper = mix(0.84, 1.14, clamp(rel.y * 0.5 + 0.5, 0.0, 1.0));
    vec2 domeP = vec2(rel.x / taper, rel.y);
    float domeR = length(domeP);

    // Ground plane soft clip so flames rise strictly UP from fighter's feet
    float feetY = p.feetHead.y;
    float aboveFeet = 1.0 - smoothstep(feetY + rad.y * 0.06, feetY + rad.y * 0.24, vUv.y);

    // ---- 1. Air-Pressure Heat-Wave Refraction Distortion (UE5 Sparking! ZERO) ----
    vec3 sceneCol = baseCol;
    if (p.cfg.x > 0.01 && domeR < 1.65) {
        float domeMask = smoothstep(1.55, 0.52, domeR) * vis * mix(0.45, 1.0, barrierOn);
        vec2 warpUv = vec2(domeP.x * 2.6, domeP.y * 2.2 + t * 3.8);
        vec2 nVec = vec2(vnoise(warpUv) - 0.5, vnoise(warpUv + vec2(5.2, 1.3)) - 0.5);
        float ripple = sin(domeR * 18.0 - t * 14.0) * exp(-abs(domeR - 1.05) * 3.5);
        vec2 radialDir = normalize(rel + vec2(0.0001, 0.0001));
        vec2 off = (nVec * 0.009 + radialDir * ripple * 0.006) * domeMask * p.cfg.x * (0.65 + 0.55 * charge + burst * 0.8);
        vec2 uvMin = p.scissorUv.xy + vec2(0.001, 0.001);
        vec2 uvMax = p.scissorUv.zw - vec2(0.001, 0.001);
        vec2 refrUv = clamp(vUv + off, uvMin, uvMax);
        float refrDepth = texture(depthTex, refrUv).r;
        if (refrDepth <= fighterDepth + 0.042) {
            float edgeChroma = smoothstep(0.72, 1.12, domeR) * smoothstep(1.45, 1.05, domeR) * 0.35;
            vec2 cOff = radialDir * 0.0022 * edgeChroma * p.cfg.x;
            sceneCol.r = texture(srcTex, clamp(refrUv + cOff, uvMin, uvMax)).r;
            sceneCol.g = texture(srcTex, refrUv).g;
            sceneCol.b = texture(srcTex, clamp(refrUv - cOff, uvMin, uvMax)).b;
        }
    }

    // ---- 2. Silhouette-Hugging Incandescent Body Rim (auxTex) ----
    float auxC = texture(auxTex, vUv).r;
    float nearDepth = 1.0 - smoothstep(0.045, 0.12, abs(sceneDepth - fighterDepth));
    float onFighter = step(0.015, auxC) * nearDepth;
    vec2 uvMin = p.scissorUv.xy + vec2(0.0005, 0.0005);
    vec2 uvMax = p.scissorUv.zw - vec2(0.0005, 0.0005);
    vec2 pxStep = vec2(1.0 / (1024.0 * aspectX), 1.0 / 1024.0) * 3.5;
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

    // Keep fighter's face & torso crisp & readable (only subtle 14% translucent veil over center)
    float bodyCut = mix(1.0, 0.14, onFighter * (1.0 - innerRim));

    // ---- 3. Volumetric Cel-Shaded Rising Anime Flames ----
    float riseSpeed = 4.6 + charge * 2.8 + burst * 2.5;
    vec2 flameP = vec2(rel.x * 2.15, rel.y * 1.45);
    vec2 warp = vec2(
        fbm(flameP * 1.35 + vec2(0.0, t * riseSpeed * 0.55)),
        fbm(flameP * 1.35 + vec2(4.7, t * riseSpeed * 0.75))
    );
    float turb = fbm(flameP * 1.9 + (warp - 0.5) * 1.45 + vec2(0.0, t * riseSpeed));
    float spikes = ridged(vec2(rel.x * 3.8, rel.y * 1.5 + t * riseSpeed * 1.15));

    float topBoost = smoothstep(0.6, -1.1, rel.y);
    float flameR = length(vec2(rel.x / mix(0.95, 0.72, topBoost), (rel.y + 0.14) / 1.28));
    float flameDensity = (1.16 - flameR) + (turb - 0.45) * 0.68 + (spikes - 0.35) * 0.42;

    // Crisp Sparking! ZERO anime cel bands + dark cel-ink inner licks
    float bandOuter = smoothstep(0.20, 0.27, flameDensity);
    float bandMid   = smoothstep(0.42, 0.49, flameDensity);
    float bandCore  = smoothstep(0.68, 0.76, flameDensity);
    float celInk    = smoothstep(0.33, 0.37, flameDensity) * (1.0 - smoothstep(0.39, 0.43, flameDensity));

    vec3 colWhite = mix(vec3(1.0, 1.0, 1.0), p.colCore.rgb, 0.22);
    vec3 flameCol = p.colEdge.rgb * bandOuter * 0.85
                  + p.colCore.rgb * bandMid * 0.98
                  + colWhite * bandCore * 0.78;
    flameCol = mix(flameCol, p.colEdge.rgb * 0.20, celInk * 0.58);
    flameCol *= bodyCut * aboveFeet;

    // ---- 4. Pressurized Translucent Barrier Shell ("Barrera de Carga") ----
    vec3 barrierCol = vec3(0.0);
    if (barrierOn > 0.05 || burst > 0.05) {
        float bWeight = max(barrierOn, burst);
        float shellDist = abs(domeR - (1.06 + burst * 0.16));
        float shellFresnel = exp(-shellDist * 15.0) * (0.65 + 0.35 * sin(rel.y * 14.0 + t * 18.0));
        float shellOuter = exp(-abs(domeR - (1.22 + burst * 0.24)) * 18.0) * 0.42;
        float domeFill = smoothstep(1.12, 0.75, domeR) * (0.11 + 0.08 * sin(domeR * 12.0 - t * 10.0)) * (1.0 - onFighter * 0.82);
        barrierCol = (mix(p.colCore.rgb, colWhite, 0.48) * (shellFresnel * 1.05 + shellOuter)
                    + p.colEdge.rgb * domeFill) * bWeight * aboveFeet;
    }

    // ---- 5. High-Voltage Branched Electric Lightning Arcs ----
    vec3 boltCol = vec3(0.0);
    float boltStr = p.cfg.y * (0.28 + 0.72 * charge + burst * 0.85) * p.colSpark.a;
    if (boltStr > 0.02 && domeR < 1.75) {
        float ang = atan(domeP.y, domeP.x);
        float boltTime = floor(t * 16.0);
        for (int b = 0; b < 3; b++) {
            float fb = float(b);
            float seed = boltTime + fb * 19.37;
            float targetAng = (hash21(vec2(seed, 3.1)) - 0.5) * 6.28318;
            float da = abs(atan(sin(ang - targetAng), cos(ang - targetAng)));
            float jag = (vnoise(vec2(domeR * 14.0 + fb * 7.0, seed * 0.7)) - 0.5) * 0.42;
            float arcLine = exp(-abs(da + jag) * 26.0) * smoothstep(0.38, 0.58, domeR) * smoothstep(1.55, 0.95, domeR);
            float ringJag = (vnoise(vec2(ang * 8.0 + fb * 5.0, seed)) - 0.5) * 0.22;
            float ringArc = exp(-abs(domeR - (0.98 + fb * 0.14 + ringJag)) * 55.0) * smoothstep(0.65, 0.95, vnoise(vec2(ang * 3.0, seed + 1.7)));
            float flash = step(0.35, hash21(vec2(seed, fb + 7.1)));
            boltCol += mix(p.colSpark.rgb, vec3(1.0, 1.0, 1.0), 0.52) * (arcLine * 1.25 + ringArc * 1.45) * flash;
        }
        boltCol *= boltStr * mix(1.0, 0.35, onFighter);
    }

    // ---- 6. Ground Pressure Shockwave Rings & Terrain Light Pool ----
    vec2 feetUv = p.feetHead.xy;
    vec2 gRel = (vUv - feetUv) / vec2(rad.x * 1.85, max(rad.x * 0.42 * aspectX, 0.012));
    float gDist = length(gRel);
    float groundMask = smoothstep(0.03, 0.18, sceneDepth) * (1.0 - onFighter);
    float wavePhase1 = fract(t * 2.2);
    float wavePhase2 = fract(t * 2.2 + 0.5);
    float gRing1 = exp(-abs(gDist - wavePhase1 * 1.45) * 18.0) * (1.0 - wavePhase1);
    float gRing2 = exp(-abs(gDist - wavePhase2 * 1.45) * 18.0) * (1.0 - wavePhase2);
    float gPool = exp(-gDist * gDist * 1.8) * 0.48;
    vec3 groundCol = (mix(p.colCore.rgb, colWhite, 0.38) * (gRing1 + gRing2) * 1.2 + p.colEdge.rgb * gPool)
                   * groundMask * (0.55 + 0.65 * charge + burst * 0.8) * max(barrierOn, 0.45);

    // ---- 7. Rising High-Speed Ki Sparks / Embers ----
    vec3 sparkCol = vec3(0.0);
    if (domeR < 1.85) {
        vec2 spUv = vec2(rel.x * 7.5, rel.y * 3.2 + t * 5.5);
        vec2 spId = floor(spUv);
        vec2 spF = fract(spUv) - 0.5;
        float rnd = hash21(spId);
        if (rnd > 0.72) {
            vec2 off = vec2(hash21(spId + 11.3) - 0.5, hash21(spId + 27.9) - 0.5) * 0.55;
            vec2 d = (spF - off) * vec2(5.5, 1.2);
            float sp = exp(-dot(d, d) * 16.0) * smoothstep(1.80, 0.75, domeR) * smoothstep(0.25, 0.65, domeR);
            sparkCol = mix(p.colSpark.rgb, vec3(1.0, 1.0, 1.0), 0.55) * sp * 1.55 * (0.6 + 0.6 * charge + burst) * aboveFeet;
        }
    }

    // ---- 8. MAX Power / Sparking! Explosive Radial Burst ----
    vec3 burstCol = vec3(0.0);
    if (burst > 0.01) {
        float bAng = atan(rel.y, rel.x);
        float rays = pow(max(0.0, sin(bAng * 18.0 + t * 12.0) * 0.5 + 0.5), 4.0);
        float bRing = exp(-abs(domeR - (1.02 + fract(t * 3.2) * 1.15)) * 13.0);
        float bGlow = exp(-domeR * 1.5) * 0.35;
        burstCol = (colWhite * bRing * 1.25 + mix(p.colCore.rgb, colWhite, 0.42) * rays * exp(-domeR * 1.15) * 0.75 + p.colCore.rgb * bGlow)
                 * burst * mix(1.0, 0.16, onFighter);
    }

    // ---- Composite all layers with HDR-safe anime bloom shoulder ----
    vec3 rimCol = mix(p.colCore.rgb, vec3(1.0, 1.0, 1.0), 0.60) * (innerRim * 1.15 + outerRim * 0.85);
    vec3 fx = (flameCol + barrierCol + rimCol + boltCol + groundCol + sparkCol + burstCol) * intensity * alphaIn * vis;

    vec3 finalCol = sceneCol + fx;
    finalCol = finalCol / (1.0 + max(vec3(0.0, 0.0, 0.0), finalCol - 0.85) * 0.48);
    outColor = vec4(clamp(finalCol, 0.0, 1.0), 1.0);
}
