// GLSL for GemMaterial. Written for three's ShaderMaterial on WebGL2 (GLSL ES 3.00 with the
// `attribute` / `varying` / `gl_FragColor` aliases three injects).
//
// Each fragment knows which convex solid it belongs to and reads that solid's planes from a float
// texture. Refraction is traced analytically against those planes: enter, bounce by total internal
// reflection until the ray escapes, then look up the environment in the exit direction.

export const GEM_VERTEX = /* glsl */ `
attribute float gemId;
varying vec3 vLocal;
varying vec3 vRay;
varying vec3 vNrm;
flat varying float vId;
flat varying vec3 vM0;
flat varying vec3 vM1;
flat varying vec3 vM2;

void main() {
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
    m = m * instanceMatrix;
  #endif
  mat4 inv = inverse(m);
  // the ray is kept in the gem's own space, where the planes live
  if (isOrthographic) {
    vec3 dW = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
    vRay = mat3(inv) * dW;
  } else {
    vRay = position - (inv * vec4(cameraPosition, 1.0)).xyz;
  }
  vLocal = position;
  vNrm = normal;
  vId = gemId;
  vM0 = m[0].xyz; vM1 = m[1].xyz; vM2 = m[2].xyz;
  gl_Position = projectionMatrix * viewMatrix * (m * vec4(position, 1.0));
}
`;

export const GEM_FRAGMENT = /* glsl */ `
#define HEADER 10
#define PI 3.14159265

uniform highp sampler2D uData;
uniform mat3 uHue;
uniform vec4 uOptics;    // x colour density, y veils, z milk, w striation
uniform vec4 uOptics2;   // x bevel, y iridescence, z glow, w environment gain
uniform vec4 uSurface;   // x roughness, y relief, z grain scale, w patina
uniform vec4 uPattern;   // x pattern scale, y contrast, z lines, w cracks
uniform vec4 uPlay;      // x play of colour, y hue shift along the spectrum, z hue spread, w inclusions
uniform float uDepth;    // how far under the surface the colour layer sits
uniform vec4 uTrace;     // x bounces, y dispersion mode (0 off, 1 exit only, 2 per channel), z dispersion scale, w ior offset
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uAmbient;
uniform vec3 uRoot;
uniform vec3 uEnvSky;
uniform vec3 uEnvHorizon;
uniform vec3 uEnvGround;
uniform vec3 uEnvKey;
uniform vec3 uEnvStrip;
uniform vec4 uEnvParams;  // x rotation, y sparkle, z contrast flags, w unused
#ifdef GEM_ENV_CUBE
  uniform samplerCube uEnvMap;
#endif
#ifdef GEM_ENV_EQUIRECT
  uniform sampler2D uEnvMap;
#endif

varying vec3 vLocal;
varying vec3 vRay;
varying vec3 vNrm;
flat varying float vId;
flat varying vec3 vM0;
flat varying vec3 vM1;
flat varying vec3 vM2;

int gRow;
vec4 head(int i) { return texelFetch(uData, ivec2(i, gRow), 0); }
vec4 plane(int i) { return texelFetch(uData, ivec2(HEADER + i, gRow), 0); }
vec3 toWorld(vec3 d) { return normalize(d.x * vM0 + d.y * vM1 + d.z * vM2); }
float sat(float x) { return clamp(x, 0.0, 1.0); }

// ---- value noise with analytic derivative: xyz = gradient, w = value in [-0.5, 0.5] ----
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float hash11(float x) { return fract(sin(x * 127.1) * 43758.5453); }
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
// cellular mosaic: xyz = a random value per cell, w = distance to the nearest cell wall
vec4 cells(vec3 x) {
  vec3 p = floor(x), f = fract(x), id = vec3(0.0);
  float d1 = 8.0, d2 = 8.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(float(i), float(j), float(k)), o = hash33(p + g), r = g + o - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = o; } else if (d < d2) { d2 = d; }
  }
  return vec4(id, sqrt(d2) - sqrt(d1));
}
// Colours in the order light is diffracted or thin-film filtered: violet, blue, cyan, green, yellow, orange, red.
// A cosine rainbow gives magenta and neon green in between, which no opal or labradorite shows.
const vec3 SPEC[7] = vec3[7](vec3(0.30, 0.05, 0.85), vec3(0.02, 0.22, 1.0), vec3(0.0, 0.72, 0.85), vec3(0.10, 0.88, 0.25), vec3(1.0, 0.84, 0.08), vec3(1.0, 0.42, 0.04), vec3(0.95, 0.06, 0.10));
vec3 spectral(float t) {
  float x = clamp(t, 0.0, 1.0) * 6.0;
  int i = int(min(floor(x), 5.0));
  return mix(SPEC[i], SPEC[i + 1], x - float(i));
}
// One layer of opal fire. Each cell is a patch of ordered silica spheres with its own orientation: its
// colour and its brightness both depend on the angle it is seen from. rgb = colour, a = how lit it is.
vec4 opalLayer(vec3 q, vec3 V, float hue, float spread, float contrast, float lineAmt) {
  vec4 c = cells(q);
  vec3 dir = normalize(c.xyz * 2.0 - 1.0);
  float ang = dot(dir, V);
  float t = hue + (c.x - 0.5) * spread * 1.5 + ang * 0.18 * spread;
  // a few patches sit at the far end of the spectrum: the orange and red accents of a good stone
  float accent = step(0.87, fract(c.z * 5.7 + 0.13)) * step(0.25, spread);
  t = mix(t, 0.66 + 0.3 * c.y, accent);
  float lit = 0.5 + 0.5 * cos(6.2832 * (ang * 1.1 + c.y));
  float w = 0.22 / max(contrast, 0.1);
  lit = smoothstep(0.55 - w, 0.55 + w, lit) * (0.4 + 0.6 * fract(c.x * 7.31 + c.z));
  // fine parallel grain inside a patch, a different direction in each
  float u = dot(q, normalize(dir.zxy + vec3(0.3, 0.1, -0.2)));
  float lines = 1.0 - lineAmt * (0.3 * (0.5 + 0.5 * sin(u * 62.0 + c.x * 20.0)) + 0.14 * (0.5 + 0.5 * sin(u * 23.0 + c.y * 9.0)));
  return vec4(spectral(t) * lines, lit);
}
// Thin dark parallel lines, unevenly spaced and not all present: twinning lamellae seen edge-on.
float lineSet(float u, float s, float du) {
  float id = floor(u), f = fract(u);
  float w = max(0.02 + 0.05 * hash11(id * 1.7 + s), du * 1.2);
  float d = abs(f - 0.3 - 0.4 * hash11(id * 2.3 + s));
  return step(0.3, hash11(id + s)) * (0.45 + 0.55 * hash11(id * 3.1 + s)) * (1.0 - smoothstep(w * 0.4, w, d)) / (1.0 + du * du * 9.0);
}
vec4 noised(vec3 x) {
  vec3 p = floor(x), w = fract(x);
  vec3 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0);
  vec3 du = 30.0 * w * w * (w * (w - 2.0) + 1.0);
  float a = hash13(p), b = hash13(p + vec3(1, 0, 0)), c = hash13(p + vec3(0, 1, 0)), d = hash13(p + vec3(1, 1, 0));
  float e = hash13(p + vec3(0, 0, 1)), f = hash13(p + vec3(1, 0, 1)), g = hash13(p + vec3(0, 1, 1)), h = hash13(p + vec3(1, 1, 1));
  float k0 = a, k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f, k7 = -a + b + c - d + e - f - g + h;
  return vec4(
    du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y),
    k0 + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z - 0.5);
}
float fbm2(vec3 p) { return noised(p).w * 0.65 + noised(p * 2.3 + 7.1).w * 0.35; }

// ---- environment: a small procedural studio, or the caller's map ----
float panel(vec2 q, vec2 c, vec2 half_, float soft) {
  vec2 d = abs(q - c) - half_;
  return 1.0 - smoothstep(0.0, soft, max(d.x, d.y));
}
vec3 envStudio(vec3 d) {
  float cr = cos(uEnvParams.x), sr = sin(uEnvParams.x);
  d = vec3(cr * d.x + sr * d.z, d.y, cr * d.z - sr * d.x);
  vec3 col = mix(uEnvHorizon, uEnvSky, smoothstep(0.0, 0.85, d.y));
  col = mix(col, uEnvGround, smoothstep(0.08, -0.4, d.y));
  // overhead softbox, seen through the plane y = 1
  if (d.y > 0.02) {
    vec2 q = d.xz / d.y;
    // crisp edges and a falloff across the panel: a soft-edged light reflects as haze, a hard-edged one as gloss
    col += uEnvKey * panel(q, vec2(0.15, -0.1), vec2(0.6, 0.4), 0.035) * (0.1 + 0.9 * smoothstep(-0.55, 0.8, q.x + q.y * 0.35));
    col += uEnvKey * 0.4 * panel(q, vec2(-1.55, 0.9), vec2(0.28, 0.7), 0.05);
  }
  // a broad, dim fill from one side gives clear stones a readable body
  col += uEnvStrip * 0.09 * smoothstep(-0.1, 1.0, dot(d, vec3(-0.78, 0.24, 0.58)));
  // two upright strip lights and a low rim behind
  float az = atan(d.z, d.x);
  float band = smoothstep(-0.28, -0.08, d.y) * (1.0 - smoothstep(0.42, 0.62, d.y));
  col += uEnvStrip * band * (1.0 - smoothstep(0.07, 0.16, abs(az - 0.55)));
  col += uEnvStrip * 0.55 * band * (1.0 - smoothstep(0.03, 0.09, abs(az + 2.2)));
  col += uEnvStrip * 0.4 * (1.0 - smoothstep(0.0, 0.07, abs(d.y + 0.16))) * (1.0 - smoothstep(0.5, 1.4, abs(az + 0.9)));
  // dark flags give the facets something to contrast against
  col *= 1.0 - uEnvParams.z * band * (1.0 - smoothstep(0.1, 0.3, abs(az - 2.3)));
  // a few pin lights: tiny and very bright, they are what dispersion splits into fire
  vec3 s1 = normalize(vec3(0.62, 0.55, 0.56)), s2 = normalize(vec3(-0.7, 0.35, -0.62)), s3 = normalize(vec3(-0.25, 0.8, 0.54));
  float sp = smoothstep(0.9965, 0.9995, dot(d, s1)) + smoothstep(0.997, 0.9996, dot(d, s2)) + 0.7 * smoothstep(0.9975, 0.9997, dot(d, s3));
  col += uEnvKey * sp * uEnvParams.y;
  return col;
}
vec3 envSample(vec3 dW) {
  #if defined(GEM_ENV_CUBE)
    float cr = cos(uEnvParams.x), sr = sin(uEnvParams.x);
    return textureLod(uEnvMap, vec3(cr * dW.x + sr * dW.z, dW.y, cr * dW.z - sr * dW.x), 0.0).rgb;
  #elif defined(GEM_ENV_EQUIRECT)
    vec2 uv = vec2(atan(dW.z, dW.x) / (2.0 * PI) + 0.5 + uEnvParams.x / (2.0 * PI), asin(clamp(dW.y, -1.0, 1.0)) / PI + 0.5);
    return textureLod(uEnvMap, uv, 0.0).rgb;
  #else
    return envStudio(dW);
  #endif
}
vec3 env(vec3 dLocal) { return envSample(toWorld(dLocal)) * uOptics2.w; }

float ggx(vec3 N, vec3 V, vec3 L, float rough, float f0) {
  vec3 H = normalize(V + L);
  float nh = sat(dot(N, H)), nl = sat(dot(N, L)), nv = sat(dot(N, V)) + 1e-4, vh = sat(dot(V, H));
  float a = rough * rough, a2 = a * a, dd = nh * nh * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * dd * dd), k = a * 0.5;
  float G = 1.0 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  float F = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  return D * G * F * 0.25 * nl;
}
vec3 hueRot(vec3 v) { return max(uHue * v, vec3(0.0)); }

// distance to where an interior ray leaves the solid
struct Hit { vec3 n; float t; int idx; };
Hit exitHit(vec3 ro, vec3 rd, int count) {
  Hit h;
  h.t = 1e9; h.n = vec3(0.0, 1.0, 0.0); h.idx = 0;
  for (int i = 0; i < count; i++) {
    vec4 pl = plane(i);
    float dn = dot(pl.xyz, rd);
    if (dn > 1e-5) {
      float t = (pl.w - dot(pl.xyz, ro)) / dn;
      if (t < h.t) { h.t = t; h.n = pl.xyz; h.idx = i; }
    }
  }
  if (h.t > 1e8) h.t = 0.0;
  h.t = max(h.t, 0.0);
  return h;
}

// one refracted ray: total internal reflection until it can escape
struct Path { vec3 dir; vec3 n; float len; float thr; int state; };   // state 0 escaped, 1 hit the root, 2 still trapped
Path tracePath(vec3 P, vec3 d0, int count, float ior, int nb, bool rooted) {
  Path p;
  p.dir = d0; p.n = vec3(0.0, 1.0, 0.0); p.len = 0.0; p.thr = 1.0; p.state = 2;
  vec3 pos = P;
  for (int b = 0; b < nb; b++) {
    Hit h = exitHit(pos, p.dir, count);
    pos += p.dir * h.t;
    p.len += h.t;
    p.n = h.n;
    if (rooted && h.idx == 0) { p.state = 1; break; }
    vec3 o = refract(p.dir, -h.n, ior);
    if (dot(o, o) > 0.5) { p.state = 0; break; }
    p.dir = reflect(p.dir, h.n);
    p.thr *= 0.97;
  }
  return p;
}
vec3 pathColor(Path p, float ior) {
  if (p.state == 1) return uRoot * p.thr;
  if (p.state == 2) return env(p.dir) * (0.6 * p.thr);
  vec3 o = refract(p.dir, -p.n, ior);
  if (dot(o, o) < 0.5) return env(reflect(p.dir, p.n)) * (0.6 * p.thr);
  float f0 = pow((ior - 1.0) / (ior + 1.0), 2.0);
  float fr = f0 + (1.0 - f0) * pow(1.0 - sat(dot(o, p.n)), 5.0);
  return env(o) * ((1.0 - fr) * p.thr);
}

void main() {
  gRow = int(vId + 0.5);
  vec4 hBase = head(0), hAxis = head(1), hSigA = head(2), hSigB = head(3), hInfo = head(4), hExtra = head(5), hMat = head(6);
  int count = int(hInfo.x + 0.5);
  bool rooted = head(9).x > 0.5;
  float seed = hInfo.y;
  vec3 axis = hAxis.xyz;
  float rad = max(hAxis.w, 1e-4);
  float len = max(hBase.w, 1e-4);
  vec3 P = vLocal;
  vec3 I = normalize(vRay);
  float pixW = length(fwidth(vLocal)) * 0.7;
  vec3 Nf = normalize(vNrm);
  vec3 rel = P - hBase.xyz;
  float hgt = dot(rel, axis);

  // bevel: lean the normal toward the neighbouring face near an edge (polished stones are already smooth)
  bool polished = head(9).y > 0.5;
  float dEdge = 1e9;
  vec3 nEdge = Nf;
  for (int i = rooted ? 1 : 0; i < (polished ? 0 : count); i++) {
    vec4 pl = plane(i);
    float cs = dot(pl.xyz, Nf);
    if (cs < 0.985) {
      float s = max(pl.w - dot(pl.xyz, P), 0.0) * inversesqrt(max(1.0 - cs * cs, 1e-4));
      if (s < dEdge) { dEdge = s; nEdge = pl.xyz; }
    }
  }
  float bev = uOptics2.x;
  float bw = max(bev * rad * 0.07, pixW * 1.3);
  vec3 N = normalize(Nf + nEdge * ((1.0 - smoothstep(0.0, bw, dEdge)) * 0.85 * step(0.001, bev)));

  // growth striations on prism faces
  float kind = hMat.x;
  float stri = hInfo.w * uOptics.w;
  float side = 1.0 - smoothstep(0.3, 0.6, abs(dot(Nf, axis)));
  if (kind > 0.5 && kind < 1.5) side = 1.0;   // metal habits (pyrite cubes) are striated on every face
  if (kind < 2.5 && abs(stri) > 0.001 && side > 0.0) {
    float coord = hgt / rad * 2.6;
    vec3 tdir = axis;
    if (stri < 0.0) {
      vec3 cx = cross(axis, Nf);
      if (dot(cx, cx) < 0.05) cx = cross(vec3(0.577), Nf);
      tdir = normalize(cx);
      coord = dot(rel, tdir) / rad * 6.0;
    }
    float fade = 1.0 / (1.0 + pow(pixW * 14.0 / rad, 2.0));
    float g = noised(vec3(coord * 1.7, seed * 37.0, 0.5)).x * 0.6 + noised(vec3(coord * 5.3, seed * 11.0, 2.5)).x * 0.3;
    N = normalize(N + tdir * (g * abs(stri) * side * 0.22 * fade));
  }
  float ndv = dot(N, -I);
  if (ndv < 0.04) N = normalize(N - I * (0.04 - ndv));

  float ior = max(hExtra.z + uTrace.w, 1.01);
  float f0 = pow((ior - 1.0) / (ior + 1.0), 2.0);
  float F = f0 + (1.0 - f0) * pow(1.0 - sat(dot(N, -I)), 5.0);

  vec3 Lw = normalize(uLightDir);
  vec3 Nw = toWorld(N), Vw = toWorld(-I);
  vec3 refl = env(reflect(I, N));
  vec3 spec = uLightColor * ggx(Nw, Vw, Lw, 0.09, f0) * 3.0;
  vec3 col;

  if (kind > 0.5) {
    // ---- opaque minerals: native metals, banded stones, opal, labradorite ----
    vec3 q = rel * (2.2 * uSurface.z / rad) + seed * 9.0;
    vec4 nz = noised(q);
    float nz2 = noised(q * 2.7 + 3.3).w;
    vec3 bump = vec3(0.0);
    float grain = 0.0;
    if (kind < 1.5) {
      // hammered, slightly pitted metal: broad dents, then three finer octaves that fade with distance
      float relief = hMat.w * uSurface.y;
      float fadeM = 1.0 / (1.0 + pow(pixW * 40.0 * uSurface.z / rad, 2.0));
      vec4 g1 = noised(q * 4.5 + 1.7), g2 = noised(q * 11.0 + 5.1), g3 = noised(q * 27.0 + 9.3);
      bump = nz.xyz * 0.35 * relief + (g1.xyz * 0.5 + g2.xyz * 0.34 * fadeM + g3.xyz * 0.2 * fadeM) * (0.25 * uSurface.y + relief * 0.9);
      grain = (g2.w * 0.6 + g3.w * 0.4) * min(uSurface.y, 2.0);
    } else if (kind < 2.5) {
      bump = nz.xyz * 0.35 * hMat.w * uSurface.y;
    }
    N = normalize(N + bump - Nf * dot(bump, Nf));
    float nv = dot(N, -I);
    if (nv < 0.04) N = normalize(N - I * (0.04 - nv));
    Nw = toWorld(N);
    float ndv2 = sat(dot(N, -I));
    vec3 R = reflect(I, N);
    float ndl = sat(dot(Nw, Lw));
    vec3 amb = uAmbient * (0.85 + 0.45 * Nw.y) + uLightColor * (0.03 * (dot(Nw, Lw) * 0.5 + 0.5));
    float rough = clamp(hMat.y * uSurface.x, 0.03, 1.0);
    if (kind < 1.5) {
      vec3 f0c = hueRot(hSigA.rgb);
      float tar = sat(hSigB.w * uSurface.w * (0.3 + nz.w * 2.4 + nz2 * 1.2));   // patina gathers in patches
      float rg = mix(rough, 0.8, tar);
      vec3 Fm = f0c + (vec3(1.0) - f0c) * (0.6 * pow(1.0 - ndv2, 5.0));
      // blurred mirror: four taps in a cone that widens with roughness
      vec3 tb = normalize(cross(R, vec3(0.31, 0.83, 0.46)));
      vec3 tc = cross(R, tb);
      float sp = rg * 0.5;
      vec3 e = (env(normalize(R + (tb + tc) * sp)) + env(normalize(R + (tb - tc) * sp)) + env(normalize(R - (tb + tc) * sp)) + env(normalize(R - (tb - tc) * sp))) * 0.25;
      rg = clamp(rg + grain * 0.25, 0.06, 0.9);
      // a tight highlight, a broad sheen that follows the light, and only a little flat fill: metal reads by contrast
      vec3 direct = uLightColor * (ggx(Nw, Vw, Lw, max(rg, 0.07), 1.0) * 4.2 + ggx(Nw, Vw, Lw, 0.5, 1.0) * 1.1 + pow(ndl, 2.0) * 0.22);
      float cavity = smoothstep(-0.3, 0.12, grain * 0.7 + nz.w * 0.7);
      vec3 metal = (min(e, vec3(9.0)) * 1.8 + direct + amb * (0.22 + rg * 0.4)) * Fm * mix(f0c * 0.5, vec3(1.0), cavity);
      col = mix(metal, hSigB.rgb * (amb + uLightColor * (ndl * 0.6)), tar);
    } else if (kind > 2.5) {
      vec3 V = -I;
      float Fd = 0.045 + 0.955 * pow(1.0 - ndv2, 5.0);
      vec3 gloss = min(env(R), vec3(6.0)) * Fd + uLightColor * (ggx(Nw, Vw, Lw, max(rough, 0.05), 0.05) * 3.0);
      vec3 body = hueRot(hSigA.rgb);
      float amount = hSigB.w * uPlay.x;
      float hue = hExtra.x + uPlay.y;
      float spread = hInfo.w * uPlay.z;
      float sc = hMat.z * uPattern.x;
      vec3 qs = rel / rad;
      float px = pixW / rad;   // one pixel, in stone units
      vec3 warp = vec3(noised(qs * 1.3 + seed * 7.0).w, noised(qs * 1.3 + 31.7 + seed).w, noised(qs * 1.3 + 57.3 - seed).w);
      float wrap = sat(dot(Nw, Lw) * 0.6 + 0.4);
      if (kind < 3.5) {
        // ---- opal: three layers of patches at three depths, big flashes down to pinfire ----
        float milk = hMat.w;
        vec3 sdir = normalize(head(8).xyz);
        vec3 qa = qs - sdir * (dot(qs, sdir) * 0.42) + warp * 0.3;   // squeezed and warped: shards, not round cells
        vec3 dv = V * (uDepth * 0.07);
        float lod = sat(px * sc * 2.6 - 0.25);
        vec4 A = opalLayer((qa - dv * 2.0) * sc + seed * 17.0, V, hue, spread, uPattern.y, uPattern.z * (1.0 - lod));
        vec4 B = opalLayer((qa - dv) * sc * 2.3 + 4.7 + seed, V, hue + 0.05, spread, uPattern.y, uPattern.z * (1.0 - sat(lod * 2.3)));
        vec4 C = opalLayer(qa * sc * 5.3 + 9.1, V, hue - 0.04, spread, uPattern.y, 0.0);
        vec3 fire = A.rgb * A.a;
        fire = mix(fire, B.rgb * B.a, (1.0 - A.a) * 0.6);   // medium patches fill what the broad ones leave dark
        fire += C.rgb * (C.a * C.a * 0.5 * (1.0 - sat(px * sc * 14.0)) * (1.0 - 0.7 * max(A.a, B.a)));
        fire = mix(fire, spectral(hue) * 0.3, lod);          // too small to resolve: settle on the mean colour
        // a milky stone scatters the colour: paler and softer
        fire = mix(fire, mix(vec3(dot(fire, vec3(0.3333))), fire, 0.75), milk * 0.5);
        float zone = smoothstep(0.05, 0.45, fbm2(qs * 0.7 + seed * 3.0) + 0.1);
        body = mix(body, body + spectral(hue) * 0.16, zone * (1.0 - milk));
        vec3 bodyLit = amb * 1.25 + uLightColor * (0.1 + 0.3 * wrap) * (1.0 - 0.35 * milk);
        vec3 fireLit = amb * 1.1 + uLightColor * (0.1 + 0.2 * wrap);
        vec3 rim = body * (milk * 0.35 * pow(1.0 - ndv2, 2.0));   // light bleeding through the thin edge
        vec3 stoneCol = body * bodyLit + rim + fire * fireLit * amount;
        // host rock (boulder opal): rough ironstone patches and specks with no fire and no polish
        float rockAmt = hSigA.w * uPlay.w;
        float rock = 0.0;
        if (rockAmt > 0.001) {
          float rn = fbm2(qs * 0.9 + 3.1 + seed * 5.0) + noised(qs * 4.3 + 1.7).w * 0.3 + noised(qs * 13.0).w * 0.12;
          rock = smoothstep(0.0, 0.05, rn - (0.36 - rockAmt * 0.8));
          rock = max(rock, smoothstep(0.34, 0.4, noised(qs * 19.0 + 5.3).w + noised(qs * 47.0).w * 0.2) * smoothstep(-0.1, 0.2, rn + 0.25));
        }
        float sand = (noised(qs * 7.0).w + 0.5) * (0.6 + 0.8 * (noised(qs * 23.0).w + 0.5));
        vec3 rockCol = hSigB.rgb * (0.55 + 1.1 * sand) * (amb * 1.3 + uLightColor * (0.5 * ndl));
        col = mix(stoneCol + gloss, rockCol + gloss * 0.12, rock);
      } else {
        // ---- labradorite: one sheen under the surface, brightest when its twinning planes mirror the light ----
        vec3 pn = normalize(head(7).xyz);
        vec3 Ll = normalize(vec3(dot(vM0, Lw), dot(vM1, Lw), dot(vM2, Lw)));
        float aV = abs(dot(V, pn)), aH = abs(dot(normalize(V + Ll), pn));
        float flash = smoothstep(0.4, 0.95, mix(aV, aH, 0.5));
        vec3 ql = qs - V * (uDepth * 0.05);
        // film thickness varies slowly across the stone: broad colour zones in spectral order
        float zones = fbm2((ql + warp * 0.55) * 0.6 * sc + seed * 3.0);
        float t = hue + spread * (zones * 2.4 + (aV - 0.75) * 0.6);
        float gold = smoothstep(0.2, 0.4, fbm2((ql - warp * 0.4) * 0.42 * sc + 11.0 + seed * 2.0));
        t += gold * 0.5 * step(0.01, spread);   // some zones swing through green to gold
        vec3 sheenCol = spectral(t);
        // twinning lamellae, and a fainter set crossing them
        vec3 l1 = normalize(cross(pn, vec3(0.21, 0.93, 0.31)));
        vec3 l2 = normalize(cross(pn, l1) + l1 * 0.45);
        float line = max(lineSet(dot(qs, l1) * 34.0 + noised(qs * 1.5).w * 0.8, seed * 31.0, px * 34.0), 0.45 * lineSet(dot(qs, l2) * 17.0, seed * 17.0 + 3.0, px * 17.0));
        float bands = 0.8 + 0.4 * (noised(vec3(dot(qs, l1) * 5.0, seed * 9.0, 0.5)).w + 0.5);
        // crack network, coarse and fine
        float cw = max(0.02, px * 3.2);
        vec4 ck = cells((qs + warp * 0.22) * 2.6 + seed * 13.0);
        float crack = (1.0 - smoothstep(0.0, cw, ck.w)) * smoothstep(-0.3, 0.1, noised(qs * 0.8 + 23.0).w);
        vec4 ck2 = cells((qs - warp * 0.2) * 6.1 + 5.0);
        crack = max(crack, (1.0 - smoothstep(0.0, cw * 1.8, ck2.w)) * 0.4);
        crack = sat(crack * uPattern.w) / (1.0 + pow(px * 9.0, 2.0));
        // inclusions: dull dark patches with speckled edges, more of them toward the base
        float amt = hSigA.w * uPlay.w;
        float inc = fbm2(qs * 1.1 + 7.0 + seed * 2.0) + noised(qs * 5.0 + 3.0).w * 0.24 + noised(qs * 14.0 + 9.0).w * 0.16 + noised(qs * 37.0).w * 0.1 + (0.4 - hgt / len) * 0.22;
        float dark = amt > 0.001 ? smoothstep(0.0, 0.1, inc - (0.3 - 0.4 * amt)) * 0.92 : 0.0;
        float vis = (0.1 + 0.9 * flash) * (1.0 - dark) * (1.0 - 0.55 * sat(line * uPattern.z)) * (1.0 - 0.7 * crack) * bands;
        vec3 sheen = sheenCol * vis * (amb * 1.3 + uLightColor * (0.12 + 0.22 * wrap)) * amount;
        sheen = max(mix(vec3(dot(sheen, vec3(0.3333))), sheen, 1.3), vec3(0.0)) * 0.85;
        vec3 bodyC = body * (amb * 1.3 + uLightColor * (0.12 + 0.35 * wrap)) * (1.0 - 0.45 * crack) * mix(1.0, 0.5, dark);
        col = bodyC + sheen + gloss;
      }
    } else {
      // bands: parallel layers (onyx) or concentric shells (malachite), warped by noise
      float t = hgt / rad;
      if (hSigA.w > 1.5) t = length(P - (hBase.xyz + axis * (rad * 0.55))) / rad;
      t = t * hMat.z * uPattern.x + nz.w * 1.3 + nz2 * 0.6 + seed * 5.0;
      float wv = (0.5 + 0.5 * sin(t * 6.2832)) * 0.75 + (0.5 + 0.5 * sin(t * 17.3 + 1.3)) * 0.25;
      float thin = sat((hExtra.x - 1.0) / 4.0);   // 0 = even bands, 1 = thin seams of the second colour
      float lo = mix(0.25, 0.8, thin);
      vec3 alb = hueRot(mix(hSigA.rgb, hSigB.rgb, smoothstep(lo, lo + mix(0.5, 0.1, thin) / max(uPattern.y, 0.1), wv)));
      float Fd = 0.05 + 0.95 * pow(1.0 - ndv2, 5.0);
      col = alb * (amb + uLightColor * (ndl * 0.38)) + min(env(R), vec3(4.0)) * Fd * (1.0 - rough * 0.8) + uLightColor * (ggx(Nw, Vw, Lw, max(rough, 0.07), 0.05) * 3.0);
    }
  } else {
    // ---- refraction, traced per colour channel when dispersion is on ----
    int nb = int(uTrace.x);
    float disp = hExtra.w * uTrace.z;
    vec3 dG = refract(I, N, 1.0 / ior);
    vec3 refr;
    vec3 lens;
    if (uTrace.y > 1.5 && disp > 0.0005) {
      Path pr = tracePath(P, refract(I, N, 1.0 / (ior - disp)), count, ior - disp, nb, rooted);
      Path pg = tracePath(P, dG, count, ior, nb, rooted);
      Path pb = tracePath(P, refract(I, N, 1.0 / (ior + disp)), count, ior + disp, nb, rooted);
      refr = vec3(pathColor(pr, ior - disp).r, pathColor(pg, ior).g, pathColor(pb, ior + disp).b);
      lens = vec3(pr.len, pg.len, pb.len);
    } else {
      Path pg = tracePath(P, dG, count, ior, nb, rooted);
      lens = vec3(pg.len);
      if (uTrace.y > 0.5 && disp > 0.0005) {
        // one path, split only where it leaves the stone: most of the fire for a third of the cost
        refr = vec3(pathColor(pg, ior - disp * 1.6).r, pathColor(pg, ior).g, pathColor(pg, ior + disp * 1.6).b);
      } else {
        refr = pathColor(pg, ior);
      }
    }

    // body colour: Beer-Lambert along the traced path, with growth zoning
    Hit h0 = exitHit(P, dG, count);
    float t0 = h0.t;
    vec3 mid = P + dG * (t0 * 0.5);
    float hmid = dot(mid - hBase.xyz, axis) / len;
    float zone = 1.0;
    if (hSigA.w > 1.5) {
      // colour concentrated in the core, as in zoned fluorite
      float core = length(mid - (hBase.xyz + axis * (rad * 0.55))) / rad;
      zone = smoothstep(0.3, 1.0, core + fbm2(mid * (1.4 / rad) + seed * 3.0) * 0.5 + (seed - 0.5) * 0.5);
    } else if (hSigA.w > 0.5) {
      zone = smoothstep(0.1, 0.8, hmid + (seed - 0.5) * 0.3);
    }
    vec3 sig = hueRot(mix(hSigA.rgb, hSigB.rgb, zone)) * uOptics.x;
    refr *= exp(-sig * lens);

    // milky root and healed-fracture veils catch light inside the crystal
    vec3 lit = uAmbient * 0.95 + uLightColor * 0.14;
    float scat = 0.0;
    float milk = hSigB.w * uOptics.z;
    if (milk > 0.001) {
      float tau = 0.0;
      for (int i = 0; i < 3; i++) {
        vec3 q = P + dG * (t0 * (float(i) + 0.5) / 3.0);
        float hf = dot(q - hBase.xyz, axis) / len;
        tau += smoothstep(0.8, 0.0, hf) * sat(0.7 + fbm2(q * (1.3 / rad) + seed * 5.0) * 1.1);
      }
      scat = 1.0 - exp(-tau * milk * t0 / (3.0 * rad) * 1.1);
    }
    vec3 irid = vec3(0.0);
    float va = hExtra.x * uOptics.y;
    if (va > 0.001) {
      for (int i = 0; i < 2; i++) {
        vec4 vp = head(7 + i);
        float dn = dot(vp.xyz, dG);
        if (abs(dn) > 1e-4) {
          float tv = (vp.w - dot(vp.xyz, P)) / dn;
          if (tv > 0.0 && tv < t0) {
            vec3 q = P + dG * tv;
            vec4 nz = noised(q * (2.6 / rad) + vec3(seed * 13.0, float(i) * 3.7, 0.0));
            float m = smoothstep(0.02, 0.3, nz.w + nz.x * 0.25) * sat(va);
            scat = scat + (1.0 - scat) * m * 0.5;
            irid += (0.5 + 0.5 * cos(6.2832 * (dn * 2.5 + nz.w * 2.0 + vec3(0.0, 0.33, 0.67)))) * (m * abs(dn));
          }
        }
      }
    }
    vec3 body = exp(-sig * hExtra.y);
    vec3 glow = body * (uOptics2.z * hInfo.z * (0.06 + 0.7 * (1.0 - exp(-lens.g / (rad * 2.5)))));
    vec3 inside = refr * (1.0 - scat) + lit * (0.9 * scat) * mix(vec3(1.0), body, 0.75) + irid * lit * (0.5 * uOptics2.y) + glow;
    col = refl * F + spec + inside * (1.0 - F);
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
