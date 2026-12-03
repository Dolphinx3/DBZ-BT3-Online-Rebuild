#version 450
// PC only: Dragon Ball: Sparking! ZERO — True 3D Volumetric Ki Charge Barrier & Aura
// Native GPU full-resolution pass (d->native == 7), controlled exclusively by F1 > Effects toggle.
// Anchored in true 3D world space using the battle camera basis (camRight, camUp, camFwd) and fighter
// world spine (worldUp) so orbiting 360 deg or looking from above/below orbits AROUND the 3D flames.
layout(location = 0) in vec2 vUv;
layout(location = 0) out vec4 outColor;
layout(set = 2, binding = 0) uniform sampler2D srcTex;
layout(set = 2, binding = 1) uniform sampler2D depthTex;
layout(set = 2, binding = 2) uniform sampler2D auxTex;
layout(set = 3, binding = 0) uniform Params {
    vec4 centerRad;  // xy: fighter center UV, zw: screen radius (rx, ry) scaled by ignScale
    vec4 feetHead;   // xy: fighter feet UV, z: feetDepthNorm, w: fighterDepthNorm
    vec4 colCore;    // rgb: Sparking! ZERO primary aura colour, a: overall alpha (with exponential ignition)
    vec4 colEdge;    // rgb: Sparking! ZERO deep outer flame colour, a: ignScale (0.22..1.10)
    vec4 colSpark;   // rgb: Sparking! ZERO spark & lightning colour, a: spark/electric weight
    vec4 state;      // x: host timeSec, y: chargeLevel (0..1), z: burstAmount (0..1), w: user intensity
    vec4 cfg;        // x: distortStrength, y: lightningStrength, z: aspectX, w: ignWave (0..1)
    vec4 scissorUv;  // xy: min scissor UV, zw: max scissor UV (split-screen safe clamp)
    vec4 camRight;   // xyz: world-space camera right vector
    vec4 camUp;      // xyz: world-space camera up vector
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

// Seamless 3D world-locked cylindrical noise: uses (cos(theta), sin(theta)) so there is ZERO seam at +-pi
float cylNoise(vec3 pos, float freqA, float freqY, float scrollY) {
    float ang = atan(pos.z, pos.x);
    vec2 ring = vec2(cos(ang), sin(ang)) * freqA;
    float n1 = vnoise(vec2(ring.x + pos.z * 0.6, pos.y * freqY - scrollY));
    float n2 = vnoise(vec2(ring.y - pos.x * 0.6 + 7.3, pos.y * freqY * 1.15 - scrollY * 1.12));
    return (n1 + n2) * 0.5;
}

float cylFbm(vec3 pos, float scrollY) {
    float v = 0.0;
    float a = 0.52;
    float fa = 1.65;
    float fy = 1.45;
    for (int i = 0; i < 4; i++) {
        v += a * cylNoise(pos, fa, fy, scrollY);
        fa *= 1.95;
        fy *= 1.90;
        scrollY *= 1.35;
        a *= 0.48;
    }
    return v;
}

float cylRidged(vec3 pos, float scrollY) {
    float v = 0.0;
    float a = 0.55;
    float fa = 2.6;
    float fy = 1.6;
    for (int i = 0; i < 3; i++) {
        float n = 1.0 - abs(cylNoise(pos, fa, fy, scrollY) * 2.0 - 1.0);
        v += a * n * n;
        fa *= 2.05;
        fy *= 1.95;
        scrollY *= 1.25;
        a *= 0.48;
    }
    return v;
}

// True 3D teardrop / sleek anime aura profile radius as a function of local world height y (-1..+1.35)
// Smoothly rounded at the base around the feet (NO flat cut!), sleek at waist/torso, tapering to flame tips above head.
float auraProfileR(float y) {
    float baseRound = smoothstep(-1.05, -0.35, y);
    float topTaper  = mix(1.0, 0.58, smoothstep(0.15, 1.25, y));
    return (0.18 + 0.78 * baseRound) * topTaper;
}

// Evaluate volumetric cel-shaded 3D flame density at a 3D world-locked point P
float evalFlame3D(vec3 P, float t, float riseSpeed) {
    float profR = auraProfileR(P.y);
    float rXZ = length(P.xz);
    float radial = rXZ / max(profR, 0.08);
    // Smooth rounded bottom & top vertical envelope (ZERO flat horizontal cut!)
    float botEnv = smoothstep(-1.06, -0.58, P.y);
    float topEnv = 1.0 - smoothstep(0.68, 1.36, P.y);
    float turb = cylFbm(P, t * riseSpeed);
    float spikes = cylRidged(P, t * riseSpeed * 1.18);
    float d = (1.08 - radial) * botEnv * topEnv
            + (turb - 0.46) * 0.62 * botEnv
            + (spikes - 0.34) * 0.42 * smoothstep(-0.85, 0.15, P.y) * topEnv;
    return d;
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
    float ignWave = clamp(p.cfg.w, 0.0, 1.0);

    // Bounding-box early reject
    vec2 rel = (vUv - center) / rad;
    if (abs(rel.x) > 2.6 || abs(rel.y) > 2.4) {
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

    // Transform camera basis into fighter's world-locked local 3D coordinates
    vec3 cR = normalize(p.camRight.xyz);
    vec3 cU = normalize(p.camUp.xyz);
    vec3 cF = normalize(p.camFwd.xyz);

    vec3 lR = vec3(dot(cR, Wx), dot(cR, U), dot(cR, Wz));
    vec3 lU = vec3(dot(cU, Wx), dot(cU, U), dot(cU, Wz));
    vec3 lF = normalize(vec3(dot(cF, Wx), dot(cF, U), dot(cF, Wz)));

    // 3D Ray through this pixel in fighter-local 3D space (y up along fighter spine)
    vec3 rayOffset = lR * rel.x + lU * (-rel.y);
    vec3 rd = lF;
    vec3 ro = rayOffset - rd * 3.0;

    // Analytical Ray-Ellipsoid intersection for the 3D Aura Volume (sleek vertical cocoon)
    vec3 ellScale = vec3(1.05, 1.28, 1.05);
    vec3 roS = ro / ellScale;
    vec3 rdS = rd / ellScale;
    float A = dot(rdS, rdS);
    float B = dot(roS, rdS);
    float C = dot(roS, roS) - 1.0;
    float disc = B * B - A * C;

    float hitShell = 0.0;
    vec3 P_front = rayOffset;
    vec3 P_mid   = rayOffset;
    vec3 P_back  = rayOffset;
    vec3 N_front = normalize(rayOffset + vec3(0.0, 0.001, 0.0));
    float shellFresnel = 0.0;
    float domeR = length(rayOffset / ellScale);

    if (disc > 0.0) {
        float sDisc = sqrt(disc);
        float tNear = (-B - sDisc) / A;
        float tFar  = (-B + sDisc) / A;
        hitShell = 1.0;
        P_front = ro + rd * tNear;
        P_back  = ro + rd * tFar;
        P_mid   = ro + rd * ((tNear + tFar) * 0.5);
        N_front = normalize(P_front / (ellScale * ellScale));
        // True 3D Fresnel on the curved 3D barrier shell
        float ndv = clamp(abs(dot(N_front, -rd)), 0.0, 1.0);
        shellFresnel = pow(1.0 - ndv, 2.35);
    }

    // ---- 1. Air-Pressure Heat-Wave Refraction Distortion (UE5 Sparking! ZERO) ----
    vec3 sceneCol = baseCol;
    vec2 uvMin = p.scissorUv.xy + vec2(0.001, 0.001);
    vec2 uvMax = p.scissorUv.zw - vec2(0.001, 0.001);
    if (p.cfg.x > 0.01 && domeR < 1.55) {
        float domeMask = smoothstep(1.48, 0.45, domeR) * vis;
        float n1 = cylNoise(P_front, 2.4, 2.2, t * 3.8) - 0.5;
        float n2 = cylNoise(P_front + vec3(0.4, 0.2, -0.3), 2.4, 2.2, t * 3.8) - 0.5;
        float ripple = sin(domeR * 16.0 - t * 14.0) * exp(-abs(domeR - 1.0) * 3.8);
        vec2 radialDir = normalize(rel + vec2(0.0001, 0.0001));
        vec2 off = (vec2(n1, n2) * 0.0085 + radialDir * ripple * 0.0055) * domeMask * p.cfg.x * (0.65 + 0.55 * charge + burst * 0.7);
        vec2 refrUv = clamp(vUv + off, uvMin, uvMax);
        float refrDepth = texture(depthTex, refrUv).r;
        if (refrDepth <= fighterDepth + 0.042) {
            float edgeChroma = smoothstep(0.68, 1.05, domeR) * smoothstep(1.38, 0.98, domeR) * 0.35;
            vec2 cOff = radialDir * 0.0020 * edgeChroma * p.cfg.x;
            sceneCol.r = texture(srcTex, clamp(refrUv + cOff, uvMin, uvMax)).r;
            sceneCol.g = texture(srcTex, refrUv).g;
            sceneCol.b = texture(srcTex, clamp(refrUv - cOff, uvMin, uvMax)).b;
        }
    }

    // ---- 2. Silhouette-Hugging Incandescent Body Rim (auxTex) ----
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

    // ---- 3. True 3D Volumetric Cel-Shaded Rising Anime Flames (Front + Mid + Back 3D Slices) ----
    vec3 colWhite = mix(vec3(1.0, 1.0, 1.0), p.colCore.rgb, 0.18);
    vec3 flameCol = vec3(0.0);
    if (hitShell > 0.5) {
        float riseSpeed = 4.4 + charge * 2.6 + burst * 2.4;
        float dFront = evalFlame3D(P_front, t, riseSpeed);
        float dMid   = evalFlame3D(P_mid,   t + 0.13, riseSpeed * 1.08);
        float dBack  = evalFlame3D(P_back,  t + 0.27, riseSpeed * 0.94);

        // Combine 3D slices: back flames glow through behind fighter, front flames wrap around
        float dCombined = max(dFront * 0.95, max(dMid * 0.90, dBack * 0.85));

        // Crisp Sparking! ZERO Anime Cel-Shading Bands + dark cel-ink inner flame licks
        float bandOuter = smoothstep(0.18, 0.25, dCombined);
        float bandMid   = smoothstep(0.40, 0.47, dCombined);
        float bandCore  = smoothstep(0.66, 0.74, dCombined);
        float celInk    = smoothstep(0.32, 0.36, dCombined) * (1.0 - smoothstep(0.38, 0.42, dCombined));

        flameCol = p.colEdge.rgb * bandOuter * 0.88
                 + p.colCore.rgb * bandMid * 1.02
                 + colWhite * bandCore * 0.82;
        flameCol = mix(flameCol, p.colEdge.rgb * 0.18, celInk * 0.56);
        flameCol *= bodyCut;
    }

    // ---- 4. True 3D Pressurized Barrier Shell ("Barrera de Carga") ----
    vec3 barrierCol = vec3(0.0);
    if (hitShell > 0.5) {
        // World-vertical upward-traveling energy wave ripples along P_front.y
        float waveRipple = 0.65 + 0.35 * sin(P_front.y * 13.0 - t * 17.0);
        // Smooth rounded fade at very bottom tip so barrier never looks flat-cut
        float tipSoft = smoothstep(-1.12, -0.78, P_front.y);
        float domeFill = (0.09 + 0.06 * sin(P_front.y * 9.0 - t * 11.0)) * (1.0 - onFighter * 0.85);
        barrierCol = (mix(p.colCore.rgb, colWhite, 0.48) * shellFresnel * waveRipple * 1.15
                   + p.colEdge.rgb * domeFill) * tipSoft;
    }
    // Exponential Ignition Initial Pressure Shockwave Shell (expands outward on charge start)
    if (ignWave > 0.01 && ignWave < 0.98) {
        float waveR = 0.25 + ignWave * 1.35;
        float waveRing = exp(-abs(domeR - waveR) * 16.0) * (1.0 - ignWave) * (1.0 - ignWave);
        barrierCol += mix(p.colCore.rgb, colWhite, 0.65) * waveRing * 1.45 * mix(1.0, 0.25, onFighter);
    }

    // ---- 5. True 3D World-Locked Electric Lightning Arcs ----
    vec3 boltCol = vec3(0.0);
    float boltStr = p.cfg.y * (0.28 + 0.72 * charge + burst * 0.85) * p.colSpark.a;
    if (boltStr > 0.02 && hitShell > 0.5) {
        float ang3D = atan(P_front.z, P_front.x);
        float y3D = P_front.y;
        float boltTime = floor(t * 16.0);
        for (int b = 0; b < 3; b++) {
            float fb = float(b);
            float seed = boltTime + fb * 19.37;
            float targetAng = (hash21(vec2(seed, 3.1)) - 0.5) * 6.28318;
            float da = abs(atan(sin(ang3D - targetAng), cos(ang3D - targetAng)));
            float jag = (vnoise(vec2(y3D * 12.0 + fb * 7.0, seed * 0.7)) - 0.5) * 0.45;
            float arcLine = exp(-abs(da + jag) * 24.0) * smoothstep(-0.95, -0.45, y3D) * smoothstep(1.22, 0.65, y3D);
            float hJag = (vnoise(vec2(ang3D * 6.0 + fb * 5.0, seed)) - 0.5) * 0.24;
            float targetY = (hash21(vec2(seed + 4.2, fb)) - 0.5) * 1.35;
            float ringArc = exp(-abs(y3D - targetY + hJag) * 32.0) * smoothstep(0.62, 0.94, vnoise(vec2(ang3D * 3.0, seed + 1.7)));
            float flash = step(0.36, hash21(vec2(seed, fb + 7.1)));
            boltCol += mix(p.colSpark.rgb, vec3(1.0, 1.0, 1.0), 0.52) * (arcLine * 1.20 + ringArc * 1.35) * flash;
        }
        boltCol *= boltStr * mix(1.0, 0.30, onFighter);
    }

    // ---- 6. Strict Ground-Contact Shockwave Rings (ONLY on real floor polygons touching feet, NEVER in mid-air!) ----
    vec3 groundCol = vec3(0.0);
    float feetDepth = p.feetHead.z;
    float onFloorNearFeet = (1.0 - smoothstep(0.008, 0.024, abs(sceneDepth - feetDepth)))
                          * smoothstep(0.06, 0.16, sceneDepth)
                          * (1.0 - onFighter);
    if (onFloorNearFeet > 0.01) {
        vec2 feetUv = p.feetHead.xy;
        // Foreshorten ground ring accurately based on real 3D camera pitch!
        float pitchScale = clamp(abs(dot(cF, U)) * 0.85 + 0.22, 0.22, 0.95);
        vec2 gRel = (vUv - feetUv) / vec2(rad.x * 1.55, max(rad.x * 1.55 * pitchScale * aspectX * 0.55, 0.012));
        float gDist = length(gRel);
        float wp1 = fract(t * 2.2);
        float wp2 = fract(t * 2.2 + 0.5);
        float gRing1 = exp(-abs(gDist - wp1 * 1.35) * 18.0) * (1.0 - wp1);
        float gRing2 = exp(-abs(gDist - wp2 * 1.35) * 18.0) * (1.0 - wp2);
        float gPool = exp(-gDist * gDist * 2.2) * 0.42;
        groundCol = (mix(p.colCore.rgb, colWhite, 0.40) * (gRing1 + gRing2) * 1.15 + p.colEdge.rgb * gPool)
                  * onFloorNearFeet * (0.55 + 0.65 * charge + burst * 0.8);
    }

    // ---- 7. Rising High-Speed 3D Ki Sparks / Embers ----
    vec3 sparkCol = vec3(0.0);
    if (hitShell > 0.5) {
        float ang3D = atan(P_front.z, P_front.x);
        vec2 spUv = vec2(ang3D * 3.8, P_front.y * 3.4 - t * 5.2);
        vec2 spId = floor(spUv);
        vec2 spF = fract(spUv) - 0.5;
        float rnd = hash21(spId);
        if (rnd > 0.74) {
            vec2 off = vec2(hash21(spId + 11.3) - 0.5, hash21(spId + 27.9) - 0.5) * 0.55;
            vec2 d = (spF - off) * vec2(5.2, 1.25);
            float sp = exp(-dot(d, d) * 16.0) * smoothstep(-0.95, -0.35, P_front.y);
            sparkCol = mix(p.colSpark.rgb, vec3(1.0, 1.0, 1.0), 0.55) * sp * 1.50 * (0.6 + 0.6 * charge + burst);
        }
    }

    // ---- 8. MAX Power / Sparking! Explosive Radial Burst ----
    vec3 burstCol = vec3(0.0);
    if (burst > 0.01) {
        float bAng = atan(rel.y, rel.x);
        float rays = pow(max(0.0, sin(bAng * 18.0 + t * 12.0) * 0.5 + 0.5), 4.0);
        float bRing = exp(-abs(domeR - (0.95 + fract(t * 3.2) * 1.15)) * 13.0);
        float bGlow = exp(-domeR * 1.6) * 0.30;
        burstCol = (colWhite * bRing * 1.20 + mix(p.colCore.rgb, colWhite, 0.42) * rays * exp(-domeR * 1.2) * 0.72 + p.colCore.rgb * bGlow)
                 * burst * mix(1.0, 0.16, onFighter);
    }

    // ---- Composite all layers with HDR-safe anime bloom shoulder ----
    vec3 rimCol = mix(p.colCore.rgb, vec3(1.0, 1.0, 1.0), 0.58) * (innerRim * 1.12 + outerRim * 0.82);
    vec3 fx = (flameCol + barrierCol + rimCol + boltCol + groundCol + sparkCol + burstCol) * intensity * alphaIn * vis;

    vec3 finalCol = sceneCol + fx;
    finalCol = finalCol / (1.0 + max(vec3(0.0, 0.0, 0.0), finalCol - 0.85) * 0.48);
    outColor = vec4(clamp(finalCol, 0.0, 1.0), 1.0);
}
