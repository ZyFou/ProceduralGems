// ───────────────────────── WGSL ─────────────────────────
const WGSL_COMMON = /* wgsl */ `
const PI: f32 = 3.14159265;
struct View {
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  camPos: vec4f,
  params: vec4f,   // x mode (0 main, 1 mirror, 2 probe), y near, z far, w world size of a pixel at 1 m
  screen: vec4f,   // w, h, 1/w, 1/h
};
struct Scene {
  lightViewProj: mat4x4f,
  lightPos: vec4f,     // xyz, w opening radius
  lightDir: vec4f,     // xyz, w reference distance²
  lightColor: vec4f,   // rgb·intensity, w cos outer
  lightParams: vec4f,  // x cos inner, y depth bias, z shadow texel, w crystal shadow strength
  ambient: vec4f,      // rgb, w caustic strength
  fog: vec4f,          // rgb, w density
  water: vec4f,        // x level, y wave height, z wave scale, w speed
  waterAbs: vec4f,     // rgb absorption per metre, w turbidity
  waterScat: vec4f,    // rgb scatter colour, w drip rate
  caveC: vec4f,        // xyz centre, w floor proxy height
  caveR: vec4f,        // xyz radii, w time
  rockA: vec4f,        // rgb, w wetness
  rockB: vec4f,        // rgb, w texture scale
  optics: vec4f,       // x ior, y dispersion, z absorption, w veils
  optics2: vec4f,      // x striation, y bevel, z glow, w iridescence
  optics3: vec4f,      // x milk, y refraction reach, z caustic focus, w environment gain
  post: vec4f,         // x shaft density, y shaft steps, z sky gain, w unused
  post2: vec4f,
  hue0: vec4f, hue1: vec4f, hue2: vec4f,
  pointCount: vec4f,   // x count, y pool radius, z seed
  pointPos: array<vec4f, 8>,
  pointCol: array<vec4f, 8>,
};
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> scene: Scene;
@group(0) @binding(2) var noiseTex: texture_2d<f32>;
@group(0) @binding(3) var repS: sampler;
@group(0) @binding(4) var shadowO: texture_depth_2d;
@group(0) @binding(5) var shadowC: texture_depth_2d;
@group(0) @binding(6) var cmpS: sampler_comparison;
@group(0) @binding(7) var envTex: texture_cube<f32>;
@group(0) @binding(8) var clampS: sampler;

fn hash11(x: f32) -> f32 { return fract(sin(x * 127.1) * 43758.5453); }
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }

fn worldFromDepth(uv: vec2f, z: f32) -> vec3f {
  let w = view.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, z, 1.0);
  return w.xyz / w.w;
}
fn applyFog(c: vec3f, dist: f32) -> vec3f {
  return mix(c, scene.fog.rgb, 1.0 - exp(-dist * scene.fog.w));
}

// ---- key light: a shadowed spot beam entering through the ceiling opening ----
fn lightProj(wp: vec3f) -> vec3f {
  let lp = scene.lightViewProj * vec4f(wp, 1.0);
  let p = lp.xyz / max(lp.w, 1e-4);
  return vec3f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5, p.z);
}
fn inLight(p: vec3f) -> bool {
  return p.x > 0.002 && p.x < 0.998 && p.y > 0.002 && p.y < 0.998 && p.z > 0.0 && p.z < 1.0;
}
fn shadowTap(tex: texture_depth_2d, p: vec3f) -> f32 {
  return textureSampleCompareLevel(tex, cmpS, p.xy, p.z - scene.lightParams.y);
}
fn shadowSoft(tex: texture_depth_2d, p: vec3f) -> f32 {
  let tx = scene.lightParams.z * 1.5;
  var s = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      s += textureSampleCompareLevel(tex, cmpS, p.xy + vec2f(f32(x), f32(y)) * tx, p.z - scene.lightParams.y);
    }
  }
  return s / 9.0;
}
struct KL { L: vec3f, col: vec3f };
fn keyLight(P: vec3f, N: vec3f, soft: bool, crystalShadow: bool) -> KL {
  var k: KL;
  let toL = scene.lightPos.xyz - P;
  let d2 = dot(toL, toL);
  k.L = toL * inverseSqrt(d2);
  k.col = vec3f(0.0);
  let cone = smoothstep(scene.lightColor.w, scene.lightParams.x, dot(-k.L, scene.lightDir.xyz));
  if (cone <= 0.0) { return k; }
  let p = lightProj(P + N * 0.07);
  var sh = 1.0;
  var shc = 1.0;
  if (inLight(p)) {
    if (soft) { sh = shadowSoft(shadowO, p); } else { sh = shadowTap(shadowO, p); }
    if (crystalShadow) { if (soft) { shc = shadowSoft(shadowC, p); } else { shc = shadowTap(shadowC, p); } }
  }
  let gobo = clamp(0.82 + 1.2 * textureSampleLevel(noiseTex, repS, p.xy * 1.3, 2.0).a, 0.35, 1.4);
  let att = scene.lightDir.w / max(d2, 1.0);
  k.col = scene.lightColor.rgb * (cone * att * sh * gobo * mix(1.0 - scene.lightParams.w, 1.0, shc));
  return k;
}
fn ggx(N: vec3f, V: vec3f, L: vec3f, rough: f32, f0: f32) -> f32 {
  let H = normalize(V + L);
  let nh = saturate(dot(N, H));
  let nl = saturate(dot(N, L));
  let nv = saturate(dot(N, V)) + 1e-4;
  let vh = saturate(dot(V, H));
  let a = rough * rough;
  let a2 = a * a;
  let dd = nh * nh * (a2 - 1.0) + 1.0;
  let D = a2 / (PI * dd * dd);
  let k = a * 0.5;
  let G = 1.0 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  let F = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  return D * G * F * 0.25 * nl;
}

// ---- environment: probe cubemap, parallax-corrected against the cave ellipsoid ----
fn proxyDist(p: vec3f, d: vec3f) -> f32 {
  let o = (p - scene.caveC.xyz) / scene.caveR.xyz;
  let dd = d / scene.caveR.xyz;
  let a = dot(dd, dd);
  let b = dot(o, dd);
  let c = dot(o, o) - 1.0;
  var t = (-b + sqrt(max(b * b - a * c, 0.0))) / a;
  if (d.y < -1e-3) { t = min(t, max((scene.caveC.w - p.y) / d.y, 0.0)); }
  return max(t, 0.0);
}
fn sampleEnv(p: vec3f, d: vec3f) -> vec3f {
  let q = p + d * proxyDist(p, d) - scene.caveC.xyz;
  return textureSampleLevel(envTex, clampS, q, 0.0).rgb;
}

// ---- water surface: analytic waves (gradient + Hessian), plus expanding drip rings ----
struct Wave { g: vec2f, hxx: f32, hxz: f32, hzz: f32 };
fn waterWave(p: vec2f, t: f32) -> Wave {
  var w: Wave;
  let amp = scene.water.y;
  let sc = scene.water.z;
  let sp = scene.water.w;
  for (var i = 0; i < 8; i++) {
    let fi = f32(i);
    let ang = fi * 2.39996 + 0.7;
    let dir = vec2f(cos(ang), sin(ang));
    let k = sc * 3.0 * pow(1.34, fi);
    let a = amp * 0.03 / pow(1.34, fi * 1.12);
    let ph = dot(dir, p) * k + sqrt(9.8 * k) * sp * 0.3 * t + fi * 1.7;
    let ak = a * k;
    w.g += dir * (ak * cos(ph));
    let akk = ak * k * sin(ph);
    w.hxx -= akk * dir.x * dir.x;
    w.hxz -= akk * dir.x * dir.y;
    w.hzz -= akk * dir.y * dir.y;
  }
  let rate = scene.waterScat.w;
  if (rate > 0.001) {
    for (var i = 0; i < 4; i++) {
      let fi = f32(i);
      let T = (2.6 + 3.0 * hash11(fi * 3.1 + 0.3)) / rate;
      let tt = t / T + hash11(fi * 7.7 + scene.pointCount.z);
      let n = floor(tt);
      let age = (tt - n) * T;
      let h1 = hash11(n * 1.31 + fi * 17.0);
      let h2 = hash11(n * 2.17 + fi * 5.0 + 0.5);
      let cpos = vec2f(cos(h1 * 6.2832), sin(h1 * 6.2832)) * sqrt(h2) * scene.pointCount.y * 0.9;
      let dv = p - cpos;
      let r = max(length(dv), 1e-3);
      let dir = dv / r;
      let ring = 0.5 * age;
      let u = r - ring;
      let A = 0.011 * exp(-age * 0.5) * smoothstep(0.0, 0.3, age) / (1.0 + ring * 1.3);
      let k = 15.0;
      let aa = 4.5;
      let e = exp(-aa * u * u);
      let ck = cos(k * u);
      let sk = sin(k * u);
      let f1 = A * e * (-k * sk - 2.0 * aa * u * ck);
      let f2 = A * e * ((4.0 * aa * aa * u * u - 2.0 * aa - k * k) * ck + 4.0 * aa * k * u * sk);
      w.g += dir * f1;
      let tr = f1 / r;
      w.hxx += f2 * dir.x * dir.x + tr * (1.0 - dir.x * dir.x);
      w.hxz += (f2 - tr) * dir.x * dir.y;
      w.hzz += f2 * dir.y * dir.y + tr * (1.0 - dir.y * dir.y);
    }
  }
  return w;
}
// light focusing under a refracting surface: 1 / |det(I + D·Hessian)|, slightly dispersed per channel
fn caustic(p: vec2f, D: f32) -> vec3f {
  let w = waterWave(p, scene.caveR.w);
  var c: vec3f;
  for (var k = 0; k < 3; k++) {
    let dk = D * (0.94 + 0.06 * f32(k));
    let det = (1.0 + dk * w.hxx) * (1.0 + dk * w.hzz) - dk * dk * w.hxz * w.hxz;
    c[k] = 1.0 / (abs(det) + 0.14);
  }
  return min(c, vec3f(5.0));
}
`;

const WGSL_FULLSCREEN = /* wgsl */ `
struct FSO { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> FSO {
  var o: FSO;
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(p.x, 1.0 - p.y);
  return o;
}
`;

const WGSL_DEPTH = /* wgsl */ `
struct LV { viewProj: mat4x4f };
@group(0) @binding(0) var<uniform> lv: LV;
@vertex fn vs(@location(0) p: vec3f) -> @builtin(position) vec4f { return lv.viewProj * vec4f(p, 1.0); }
`;

// ───────── rock: cave shell and boulders ─────────
const WGSL_OPAQUE = WGSL_COMMON + /* wgsl */ `
struct VO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) mat: f32 };
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) m: f32) -> VO {
  var o: VO;
  o.pos = view.viewProj * vec4f(p, 1.0);
  o.wp = p; o.n = n; o.mat = m;
  return o;
}
struct Tri { h: f32, a: f32, g: vec3f };
fn triplanar(p: vec3f, n: vec3f, s: f32, lod: f32) -> Tri {
  var w = pow(abs(n), vec3f(4.0));
  w = w / (w.x + w.y + w.z);
  let tx = textureSampleLevel(noiseTex, repS, p.zy * s, lod);
  let ty = textureSampleLevel(noiseTex, repS, p.xz * s, lod);
  let tz = textureSampleLevel(noiseTex, repS, p.xy * s, lod);
  var t: Tri;
  t.h = dot(w, vec3f(tx.r, ty.r, tz.r));
  t.a = dot(w, vec3f(tx.a, ty.a, tz.a));
  t.g = w.x * vec3f(0.0, tx.b, tx.g) + w.y * vec3f(ty.g, 0.0, ty.b) + w.z * vec3f(tz.g, tz.b, 0.0);
  return t;
}
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let P = in.wp;
  let pixW = length(fwidth(P)) * 0.7;
  let mode = view.params.x;
  let level = scene.water.x;
  if (mode > 0.5 && mode < 1.5 && P.y < level - 0.03) { discard; }
  let N0 = normalize(in.n);
  let toCam = view.camPos.xyz - P;
  let dist = length(toCam);
  let V = toCam / dist;

  let ts = scene.rockB.w;
  let lod = log2(max(pixW * ts * 512.0, 1.0));
  let tA = triplanar(P, N0, ts, lod);
  let tB = triplanar(P + vec3f(3.7, 1.3, 5.1), N0, ts * 4.7, lod + 2.23);
  let tC = triplanar(P + vec3f(1.1, 7.3, 2.9), N0, ts * 19.0, lod + 4.25);
  let hgt = tA.h * 0.55 + tB.h * 0.3 + tC.h * 0.15;
  let grad = tA.g * 1.5 + tB.g * 1.0 + tC.g * 0.55;
  let N = normalize(N0 - (grad - N0 * dot(grad, N0)) * 1.25);

  let open = select(1.0, saturate(-in.mat), in.mat < 0.0);
  var alb = mix(scene.rockA.rgb, scene.rockB.rgb, smoothstep(-0.22, 0.28, tA.a + max(in.mat, 0.0) * 0.25 - 0.1));
  alb *= 0.84 + 0.16 * sin(P.y * 3.6 + tA.h * 5.0 + tA.a * 3.0);
  alb *= 0.55 + 0.9 * smoothstep(-0.45, 0.45, hgt);
  let wetBand = 1.0 - smoothstep(0.0, 0.7, P.y - level + tA.h * 0.35);
  let wet = saturate(max(wetBand, scene.rockA.w * (0.7 + tA.a * 1.4)));
  alb *= mix(1.0, 0.42, wet);
  let rough = mix(0.9, 0.2, wet);
  let ao = (0.5 + 0.5 * smoothstep(-0.4, 0.35, hgt)) * mix(0.4, 1.0, open);

  var kl = keyLight(P, N0, true, true);
  var extra = vec3f(0.0);
  let cs = scene.ambient.w;
  if (cs > 0.0 && mode < 1.5) {
    let below = level - P.y;
    if (below > 0.0) {
      let c = caustic(P.xz, (below + 0.04) * scene.optics3.z);
      kl.col *= mix(vec3f(1.0), c, saturate(cs)) * exp(-scene.waterAbs.rgb * below);
    } else if (below > -3.5) {
      // light bounced off the pool onto nearby rock
      let h = -below;
      let Pw = vec3f(P.x - N0.x * h * 0.35, level, P.z - N0.z * h * 0.35);
      let lw = keyLight(Pw, vec3f(0.0, 1.0, 0.0), false, true).col;
      let c = caustic(Pw.xz + vec2f(h * 0.37, -h * 0.21), (0.35 + h * 0.5) * scene.optics3.z);
      extra = lw * max(min(c, vec3f(2.6)) - vec3f(0.55), vec3f(0.0)) * (0.16 * cs * exp(-h * 0.8)) * (0.45 + 0.55 * saturate(0.4 - N.y));
    }
  }
  let ndl = saturate(dot(N, kl.L));
  var col = alb * kl.col * (ndl * 0.6) + kl.col * ggx(N, V, kl.L, rough, 0.04) * (0.25 + wet);
  col += alb * extra;

  let pc = i32(scene.pointCount.x);
  for (var i = 0; i < pc; i++) {
    let lp = scene.pointPos[i];
    let d = lp.xyz - P;
    let r2 = dot(d, d);
    let win = saturate(1.0 - r2 / (lp.w * lp.w));
    col += alb * scene.pointCol[i].rgb * (saturate(dot(N, d * inverseSqrt(r2)) * 0.7 + 0.3) * win * win / (1.0 + r2));
  }

  let toL = scene.lightPos.xyz - P;
  let dl2 = dot(toL, toL);
  var amb = scene.ambient.rgb * mix(0.5, 1.0, N.y * 0.5 + 0.5);
  amb += scene.lightColor.rgb * (0.03 * (dot(N, toL * inverseSqrt(dl2)) * 0.5 + 0.5) * scene.lightDir.w / max(dl2, 9.0));
  col += alb * amb * ao;
  if (wet > 0.05 && mode < 0.5) {
    let fr = 0.04 + 0.96 * pow(1.0 - saturate(dot(N, V)), 5.0);
    col += min(sampleEnv(P, reflect(-V, N)), vec3f(2.5)) * (fr * wet * 0.55);
  }

  // the opening itself: bright sky seen through the roof
  let hr = scene.lightPos.w;
  let hole = 1.0 - smoothstep(hr * 0.72, hr, sqrt(dl2) + tA.h * hr * 0.6);
  col = mix(col, scene.lightColor.rgb * scene.post.z, hole);

  if (mode > 1.5) {
    if (P.y < level) { col = col * exp(-scene.waterAbs.rgb * (level - P.y) * 3.0) * 0.6 + scene.waterScat.rgb * scene.ambient.rgb; }
  } else {
    col = applyFog(col, dist);
  }
  return vec4f(col, 0.0);
}
`;

// shared by the water pass and by submerged crystal fragments
const WGSL_WATER_FN = /* wgsl */ `
fn waterShade(under: vec3f, S: vec3f, thick: f32, uv: vec2f, w: Wave, lod: f32) -> vec3f {
  let t = scene.caveR.w;
  let toCam = view.camPos.xyz - S;
  let dist = length(toCam);
  let V = toCam / dist;
  var g = w.g;
  let fl = vec2f(t * 0.011, t * 0.007) * scene.water.w;
  g += (textureSampleLevel(noiseTex, repS, S.xz * 0.21 + fl, lod).gb + textureSampleLevel(noiseTex, repS, S.xz * 0.47 - fl * 1.7, lod + 1.0).gb) * (0.1 * scene.water.y);
  let n = normalize(vec3f(-g.x, 1.0, -g.y));
  let kl = keyLight(S, vec3f(0.0, 1.0, 0.0), true, true);
  let lit = scene.ambient.rgb * 1.6 + kl.col * 0.07;
  let trans = exp(-scene.waterAbs.rgb * thick);
  let sc = scene.waterScat.rgb * lit * (1.0 - exp(-thick * scene.waterAbs.w));
  var col = under * trans + sc;
  let fr = 0.02 + 0.98 * pow(1.0 - saturate(dot(V, n)), 5.0);
  let o4 = view.viewProj * vec4f(g.x, 0.0, g.y, 0.0);
  let ruv = uv + vec2f(o4.x, -o4.y) * (1.0 / max(dist, 0.5));
  let refl = textureSampleLevel(reflTex, clampS, ruv, 0.0).rgb;
  col = mix(col, refl, fr);
  col += kl.col * ggx(n, V, kl.L, 0.07, 0.02);
  return col;
}
`;

const WGSL_WATER = WGSL_COMMON + /* wgsl */ `
@group(1) @binding(0) var sceneTex: texture_2d<f32>;
@group(1) @binding(1) var depthTex: texture_depth_2d;
@group(1) @binding(2) var reflTex: texture_2d<f32>;
` + WGSL_WATER_FN + /* wgsl */ `
struct WO { @builtin(position) pos: vec4f, @location(0) wp: vec3f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> WO {
  var q = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0), vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
  let s = max(scene.caveR.x, scene.caveR.z) * 1.4;
  var o: WO;
  o.wp = vec3f(q[i].x * s, scene.water.x, q[i].y * s);
  o.pos = view.viewProj * vec4f(o.wp, 1.0);
  return o;
}
@fragment fn fs(in: WO) -> @location(0) vec4f {
  let P = in.wp;
  let pixW = length(fwidth(P)) * 0.7;
  let uv = in.pos.xy * view.screen.zw;
  let maxPix = vec2i(view.screen.xy) - vec2i(1);
  let dist = distance(view.camPos.xyz, P);
  let Ps = worldFromDepth(uv, textureLoad(depthTex, vec2i(in.pos.xy), 0));
  let thick = max(distance(Ps, view.camPos.xyz) - dist, 0.0);
  let w = waterWave(P.xz, scene.caveR.w);
  let o4 = view.viewProj * vec4f(w.g.x, 0.0, w.g.y, 0.0);
  var uv2 = uv + vec2f(o4.x, -o4.y) * (0.35 * saturate(thick * 2.5) / max(dist, 0.5));
  var P2 = worldFromDepth(uv2, textureLoad(depthTex, clamp(vec2i(uv2 * view.screen.xy), vec2i(0), maxPix), 0));
  if (P2.y > scene.water.x) { uv2 = uv; P2 = Ps; }
  let thick2 = max(distance(P2, view.camPos.xyz) - dist, 0.0);
  let under = textureSampleLevel(sceneTex, clampS, uv2, 0.0).rgb;
  let lod = log2(max(pixW * 0.21 * 512.0, 1.0));
  var col = waterShade(under, P, thick2, uv, w, lod);
  // soft shoreline
  col = mix(textureSampleLevel(sceneTex, clampS, uv, 0.0).rgb, col, smoothstep(0.0, 0.03, thick));
  return vec4f(applyFog(col, dist), 0.0);
}
`;

// ───────── crystals: analytic ray tracing inside each convex solid ─────────
const WGSL_CRYSTAL = WGSL_COMMON + /* wgsl */ `
struct Crystal {
  base: vec4f,    // xyz root, w length
  axis: vec4f,    // xyz growth axis, w radius
  sigA: vec4f,    // rgb absorption at the root, w zoning mode
  info: vec4f,    // x first plane, y plane count, z seed, w glow scale
  veil0: vec4f,
  veil1: vec4f,
  sigB: vec4f,    // rgb absorption at the tip, w milkiness
  extra: vec4f,   // x striation (sign = direction), y veil amount, z reference length, w ior offset
  mat: vec4f,     // x material (0 clear, 1 metal, 2 banded stone, 3 opal), y roughness, z band frequency, w surface relief
};
@group(1) @binding(0) var<storage, read> crystals: array<Crystal>;
@group(1) @binding(1) var<storage, read> planes: array<vec4f>;
@group(1) @binding(2) var sceneTex: texture_2d<f32>;
@group(1) @binding(3) var bgTex: texture_2d<f32>;
@group(1) @binding(4) var<uniform> cpass: vec4f;   // x layer (0 probe/mirror, 1 far, 2 near), y bounces, z dispersion on
@group(1) @binding(5) var opaqueDepth: texture_depth_2d;
@group(1) @binding(6) var reflTex: texture_2d<f32>;
` + WGSL_WATER_FN + /* wgsl */ `
struct CVO {
  @invariant @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) n: vec3f,
  @location(2) @interpolate(flat) id: u32,
};
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) id: u32) -> CVO {
  var o: CVO;
  o.pos = view.viewProj * vec4f(p, 1.0);
  o.wp = p; o.n = n; o.id = id;
  return o;
}

fn hueRot(v: vec3f) -> vec3f {
  return max(vec3f(dot(scene.hue0.xyz, v), dot(scene.hue1.xyz, v), dot(scene.hue2.xyz, v)), vec3f(0.0));
}
struct Hit { n: vec3f, t: f32, idx: u32 };
// distance to where an interior ray leaves the solid
fn exitHit(ro: vec3f, rd: vec3f, first: u32, count: u32) -> Hit {
  var h: Hit;
  h.t = 1e9; h.n = vec3f(0.0, 1.0, 0.0); h.idx = 0u;
  for (var i = 0u; i < count; i++) {
    let pl = planes[first + i];
    let dn = dot(pl.xyz, rd);
    if (dn > 1e-5) {
      let t = (pl.w - dot(pl.xyz, ro)) / dn;
      if (t < h.t) { h.t = t; h.n = pl.xyz; h.idx = i; }
    }
  }
  if (h.t > 1e8) { h.t = 0.0; }
  h.t = max(h.t, 0.0);
  return h;
}

// what an exiting ray sees: the already-rendered frame where it lands on screen, else the probe
fn sceneSample(pos: vec3f, dir: vec3f, selfId: f32) -> vec3f {
  let env = sampleEnv(pos, dir) * scene.optics3.w;
  if (cpass.x < 0.5) { return env; }
  let q = pos + dir * min(proxyDist(pos, dir), scene.optics3.y);
  let clip = view.viewProj * vec4f(q, 1.0);
  if (clip.w < 0.05) { return env; }
  let ndc = clip.xy / clip.w;
  let uv = vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
  let edge = max(abs(ndc.x), abs(ndc.y));
  let vdir = normalize(pos - view.camPos.xyz);
  let k = (1.0 - smoothstep(0.82, 1.0, edge)) * smoothstep(-0.15, 0.25, dot(dir, vdir));
  if (k <= 0.0) { return env; }
  var s = textureSampleLevel(sceneTex, clampS, uv, 0.0);
  if (cpass.x > 1.5) {
    let px = clamp(vec2i(uv * view.screen.xy), vec2i(0), vec2i(view.screen.xy) - vec2i(1));
    if (abs(textureLoad(sceneTex, px, 0).a - selfId) < 0.5) { s = textureSampleLevel(bgTex, clampS, uv, 0.0); }
  }
  return mix(env, s.rgb, k);
}

fn rootColor() -> vec3f {
  return mix(scene.rockA.rgb, vec3f(0.7), 0.25) * (scene.ambient.rgb * 1.3 + scene.lightColor.rgb * 0.004);
}

// follow one refracted ray through the solid: total internal reflection until it escapes
fn traceRefr(P: vec3f, d0: vec3f, first: u32, count: u32, ior: f32, selfId: f32, nb: i32) -> vec4f {
  var pos = P;
  var dir = d0;
  var len = 0.0;
  var col = vec3f(0.0);
  var thr = 1.0;
  var done = false;
  let f0 = pow((ior - 1.0) / (ior + 1.0), 2.0);
  for (var b = 0; b < nb; b++) {
    let h = exitHit(pos, dir, first, count);
    pos += dir * h.t;
    len += h.t;
    if (h.idx == 0u) { col = rootColor() * thr; done = true; break; }
    let o = refract(dir, -h.n, ior);
    if (dot(o, o) > 0.5) {
      let fr = f0 + (1.0 - f0) * pow(1.0 - saturate(dot(o, h.n)), 5.0);
      col = sceneSample(pos, o, selfId) * ((1.0 - fr) * thr);
      done = true;
      break;
    }
    dir = reflect(dir, h.n);
    thr *= 0.97;
  }
  if (!done) { col = sampleEnv(pos, dir) * (0.6 * thr * scene.optics3.w); }
  return vec4f(col, len);
}

@fragment fn fs(in: CVO) -> @location(0) vec4f {
  let P = in.wp;
  let mode = view.params.x;
  let layer = cpass.x;
  let level = scene.water.x;
  if (mode > 0.5 && P.y < level - 0.03) { discard; }
  if (layer > 0.5 && layer < 1.5) {
    if (in.pos.z > textureLoad(opaqueDepth, vec2i(in.pos.xy), 0)) { discard; }
  }
  let c = crystals[in.id];
  let first = u32(c.info.x);
  let count = u32(c.info.y);
  let seed = c.info.z;
  let axis = c.axis.xyz;
  let rad = c.axis.w;
  let len = max(c.base.w, 1e-3);
  let toCam = view.camPos.xyz - P;
  let dist = length(toCam);
  let I = -toCam / dist;
  let pixW = dist * view.params.w;
  let Nf = normalize(in.n);
  let rel = P - c.base.xyz;
  let hgt = dot(rel, axis);

  // bevel: lean the normal toward the neighbouring face near an edge
  var dEdge = 1e9;
  var nEdge = Nf;
  for (var i = 1u; i < count; i++) {
    let pl = planes[first + i];
    let cs = dot(pl.xyz, Nf);
    if (cs < 0.985) {
      let s = max(pl.w - dot(pl.xyz, P), 0.0) * inverseSqrt(max(1.0 - cs * cs, 1e-4));
      if (s < dEdge) { dEdge = s; nEdge = pl.xyz; }
    }
  }
  let bev = scene.optics2.y;
  let bw = max(bev * rad * 0.07, pixW * 1.3);
  var N = normalize(Nf + nEdge * ((1.0 - smoothstep(0.0, bw, dEdge)) * 0.85 * step(0.001, bev)));

  // growth striations on prism faces
  let kind = c.mat.x;
  let stri = c.extra.x * scene.optics2.x;
  var side = 1.0 - smoothstep(0.3, 0.6, abs(dot(Nf, axis)));
  if (kind > 0.5 && kind < 1.5) { side = 1.0; }   // metal habits (pyrite cubes) are striated on every face
  if (abs(stri) > 0.001 && side > 0.0) {
    var coord = hgt / rad * 2.6;
    var tdir = axis;
    if (stri < 0.0) {
      var cx = cross(axis, Nf);
      if (dot(cx, cx) < 0.05) { cx = cross(vec3f(0.577, 0.577, 0.577), Nf); }
      tdir = normalize(cx);
      coord = dot(rel, tdir) / rad * 6.0;
    }
    let lodS = log2(max(pixW * 512.0 * 0.11 * 6.0 / rad, 1.0));
    let nz = textureSampleLevel(noiseTex, repS, vec2f(coord * 0.11, seed * 7.3 + coord * 0.013), lodS);
    N = normalize(N + tdir * (nz.g * abs(stri) * side * 0.3));
  }
  let ndv = dot(N, -I);
  if (ndv < 0.04) { N = normalize(N - I * (0.04 - ndv)); }

  let ior = scene.optics.x + c.extra.w;
  let f0 = pow((ior - 1.0) / (ior + 1.0), 2.0);
  let F = f0 + (1.0 - f0) * pow(1.0 - saturate(dot(N, -I)), 5.0);

  // reflection
  let kl = keyLight(P, Nf, false, false);
  var refl = sampleEnv(P, reflect(I, N)) * scene.optics3.w;
  let spec = kl.col * ggx(N, -I, kl.L, 0.09, f0) * 3.0;

  let selfId = f32(in.id % 2047u) + 1.0;
  var col = vec3f(0.0);
  if (kind > 0.5 && kind < 2.5) {
    // ---- opaque minerals: native metals and banded stones ----
    let V = -I;
    let lodM = log2(max(pixW * 512.0 * 0.22 / rad, 1.0));
    let nz = textureSampleLevel(noiseTex, repS, (rel.xz + rel.y * vec2f(0.37, 0.61)) * (0.22 / rad) + seed * 9.0, lodM);
    let bump = vec3f(nz.g, nz.b * 0.6 - nz.g * 0.4, nz.b) * c.mat.w;
    N = normalize(N + bump - Nf * dot(bump, Nf));
    let nv = dot(N, V);
    if (nv < 0.04) { N = normalize(N + V * (0.04 - nv)); }
    let ndv2 = saturate(dot(N, V));
    let R = reflect(I, N);
    let ndl = saturate(dot(N, kl.L));
    let toL = scene.lightPos.xyz - P;
    let dl2 = dot(toL, toL);
    var amb = scene.ambient.rgb * (0.85 + 0.45 * N.y);
    amb += scene.lightColor.rgb * (0.03 * (dot(N, toL * inverseSqrt(dl2)) * 0.5 + 0.5) * scene.lightDir.w / max(dl2, 9.0));
    let pc = i32(scene.pointCount.x);
    for (var i = 0; i < pc; i++) {
      let lp = scene.pointPos[i];
      let d = lp.xyz - P;
      let r2 = dot(d, d);
      let win = saturate(1.0 - r2 / (lp.w * lp.w));
      amb += scene.pointCol[i].rgb * (saturate(dot(N, d * inverseSqrt(r2)) * 0.7 + 0.3) * win * win / (1.0 + r2));
    }
    let rough = c.mat.y;
    if (kind < 1.5) {
      let f0c = hueRot(c.sigA.rgb);
      let tar = saturate(c.sigB.w * (0.3 + nz.a * 2.4 + nz.r * 1.2));   // patina gathers in patches
      let rg = mix(rough, 0.8, tar);
      let Fm = f0c + (vec3f(1.0) - f0c) * pow(1.0 - ndv2, 5.0);
      // blurred mirror: four probe taps in a cone that widens with roughness
      let tb = normalize(cross(R, vec3f(0.31, 0.83, 0.46)));
      let tc = cross(R, tb);
      let sp = rg * 0.5;
      let env = (sampleEnv(P, normalize(R + (tb + tc) * sp)) + sampleEnv(P, normalize(R + (tb - tc) * sp))
               + sampleEnv(P, normalize(R - (tb + tc) * sp)) + sampleEnv(P, normalize(R - (tb - tc) * sp))) * 0.25;
      let metal = (min(env, vec3f(9.0)) * scene.optics3.w + kl.col * (ggx(N, V, kl.L, max(rg, 0.07), 1.0) * 2.5) + amb * (0.15 + rg * 0.6)) * Fm;
      col = mix(metal, c.sigB.rgb * (amb + kl.col * (ndl * 0.6)), tar);
    } else {
      // bands: parallel layers (onyx) or concentric shells (malachite), warped by noise
      var t = hgt / rad;
      if (c.sigA.w > 1.5) { t = length(P - (c.base.xyz + axis * (rad * 0.55))) / rad; }
      t = t * c.mat.z + nz.a * 1.3 + nz.r * 0.6 + seed * 5.0;
      let wv = (0.5 + 0.5 * sin(t * 6.2832)) * 0.75 + (0.5 + 0.5 * sin(t * 17.3 + 1.3)) * 0.25;
      let thin = saturate((c.extra.y - 1.0) / 4.0);   // 0 = even bands, 1 = thin seams of the second colour
      let lo = mix(0.25, 0.8, thin);
      let alb = hueRot(mix(c.sigA.rgb, c.sigB.rgb, smoothstep(lo, lo + mix(0.5, 0.1, thin), wv)));
      let Fd = 0.05 + 0.95 * pow(1.0 - ndv2, 5.0);
      col = alb * (amb + kl.col * (ndl * 0.38)) + min(sampleEnv(P, R), vec3f(4.0)) * (scene.optics3.w * Fd) + kl.col * (ggx(N, V, kl.L, max(rough, 0.07), 0.05) * 3.0);
    }
  } else {
  // refraction, traced per colour channel when dispersion is on
  let disp = scene.optics.y * cpass.z;
  let nb = i32(cpass.y);
  let dG = refract(I, N, 1.0 / ior);
  var refr: vec3f;
  var lens: vec3f;
  if (disp > 0.0005) {
    let tr = traceRefr(P, refract(I, N, 1.0 / (ior - disp)), first, count, ior - disp, selfId, nb);
    let tg = traceRefr(P, dG, first, count, ior, selfId, nb);
    let tb = traceRefr(P, refract(I, N, 1.0 / (ior + disp)), first, count, ior + disp, selfId, nb);
    refr = vec3f(tr.r, tg.g, tb.b);
    lens = vec3f(tr.w, tg.w, tb.w);
  } else {
    let tg = traceRefr(P, dG, first, count, ior, selfId, nb);
    refr = tg.rgb;
    lens = vec3f(tg.w);
  }

  // body colour: Beer–Lambert along the traced path, with growth zoning
  let h0 = exitHit(P, dG, first, count);
  let t0 = h0.t;
  let mid = P + dG * (t0 * 0.5);
  let hmid = dot(mid - c.base.xyz, axis) / len;
  var zone = 1.0;
  if (c.sigA.w > 1.5) {
    // colour concentrated in the core, as in zoned fluorite
    let core = length(mid - (c.base.xyz + axis * (rad * 0.55))) / rad;
    zone = smoothstep(0.3, 1.0, core + textureSampleLevel(noiseTex, repS, mid.xz * 0.3 + mid.y * 0.17, 1.0).a * 0.5 + (seed - 0.5) * 0.5);
  } else if (c.sigA.w > 0.5) {
    zone = smoothstep(0.1, 0.8, hmid + (seed - 0.5) * 0.3);
  }
  let sig = hueRot(mix(c.sigA.rgb, c.sigB.rgb, zone)) * scene.optics.z;
  refr *= exp(-sig * lens);

  // milky root and healed-fracture veils catch light inside the crystal
  let lit = scene.ambient.rgb * 0.95 + kl.col * 0.14;
  var scat = 0.0;
  let milk = c.sigB.w * scene.optics3.x;
  if (milk > 0.001) {
    var tau = 0.0;
    for (var i = 0; i < 3; i++) {
      let q = P + dG * (t0 * (f32(i) + 0.5) / 3.0);
      let hf = dot(q - c.base.xyz, axis) / len;
      let nz = textureSampleLevel(noiseTex, repS, (q.xz + q.y * vec2f(0.37, 0.61)) * (0.3 / rad), 1.0).a;
      tau += smoothstep(0.8, 0.0, hf) * saturate(0.55 + nz * 1.8);
    }
    scat = 1.0 - exp(-tau * milk * t0 / (3.0 * rad) * 1.1);
  }
  var irid = vec3f(0.0);
  let va = c.extra.y * scene.optics.w;
  if (va > 0.001) {
    for (var i = 0; i < 2; i++) {
      var vp = c.veil0;
      if (i == 1) { vp = c.veil1; }
      let dn = dot(vp.xyz, dG);
      if (abs(dn) > 1e-4) {
        let tv = (vp.w - dot(vp.xyz, P)) / dn;
        if (tv > 0.0 && tv < t0) {
          let q = P + dG * tv;
          let e1 = normalize(cross(vp.xyz, vec3f(0.31, 0.83, 0.46)));
          let e2 = cross(vp.xyz, e1);
          let nz = textureSampleLevel(noiseTex, repS, vec2f(dot(q, e1), dot(q, e2)) * (0.3 / rad) + vec2f(seed * 13.0, f32(i) * 0.37), 0.0);
          let m = smoothstep(0.02, 0.3, nz.a + nz.r * 0.5) * saturate(va);
          scat = scat + (1.0 - scat) * m * 0.5;
          irid += (0.5 + 0.5 * cos(6.2832 * (dn * 2.5 + nz.r * 2.0 + vec3f(0.0, 0.33, 0.67)))) * (m * abs(dn));
        }
      }
    }
  }
  // opal: play of colour from patches whose hue turns with the viewing angle
  var fire = vec3f(0.0);
  if (kind > 2.5) {
    let q = P + dG * (rad * 0.2);
    let ouv = (q.xz + q.y * vec2f(0.37, 0.61)) * (0.24 / rad) + seed * 3.0;
    let o1 = textureSampleLevel(noiseTex, repS, ouv, 1.0);
    let o2 = textureSampleLevel(noiseTex, repS, ouv * 1.9 + 0.31, 1.0);
    let dom = floor(o1.a * 5.0) + 7.0 * floor(o2.a * 5.0);
    let hp = hash11(dom * 0.731 + seed * 31.0) + dot(N, -I) * 1.4 + dot(dG, axis) * 0.9;
    let pal = 0.5 + 0.5 * cos(6.2832 * (hp + vec3f(0.0, 0.33, 0.67)));
    fire = pal * pal * (smoothstep(0.45, 0.9, hash11(dom * 1.913 + 4.1)) * smoothstep(0.02, 0.25, abs(o2.r) + abs(o1.r)) * (0.4 + scene.optics2.w)) * (lit * 0.9 + kl.col * 0.06);
    scat = max(scat, 0.7);
  }
  let body = exp(-sig * c.extra.z);
  let glow = body * (scene.optics2.z * c.info.w * (0.06 + 0.7 * (1.0 - exp(-lens.g / (rad * 2.5)))));
  let inside = refr * (1.0 - scat) + lit * (select(0.9, 0.5, kind > 2.5) * scat) * mix(vec3f(1.0), body, 0.75) + irid * lit * (0.5 * scene.optics2.w) + fire + glow;

  col = refl * F + spec + inside * (1.0 - F);
  }

  if (mode < 0.5 && P.y < level && I.y < -1e-4) {
    let ts = (level - view.camPos.y) / I.y;
    let S = view.camPos.xyz + I * ts;
    let lodW = log2(max(pixW * 0.21 * 512.0, 1.0));
    col = waterShade(col, S, max(dist - ts, 0.0), in.pos.xy * view.screen.zw, waterWave(S.xz, scene.caveR.w), lodW);
  }
  col = applyFog(col, dist);
  return vec4f(col, select(1.0, selfId, layer > 0.5 && layer < 1.5));
}
`;

// ───────── volumetric light shafts (half resolution) ─────────
const WGSL_SHAFTS = WGSL_COMMON + /* wgsl */ `
@group(1) @binding(0) var depthTex: texture_depth_2d;
` + WGSL_FULLSCREEN + /* wgsl */ `
@fragment fn fs(in: FSO) -> @location(0) vec4f {
  let full = vec2i(textureDimensions(depthTex));
  let z = textureLoad(depthTex, clamp(vec2i(in.uv * vec2f(full)), vec2i(0), full - vec2i(1)), 0);
  let Pw = worldFromDepth(in.uv, z);
  let ro = view.camPos.xyz;
  var rd = Pw - ro;
  let tmax = min(length(rd), 60.0);
  rd = normalize(rd);
  let n = i32(scene.post.y);
  let jit = ign(in.pos.xy);
  let dt = tmax / f32(n);
  var acc = vec3f(0.0);
  let time = scene.caveR.w;
  for (var i = 0; i < n; i++) {
    let p = ro + rd * ((f32(i) + jit) * dt);
    if (p.y < scene.water.x) { continue; }
    let toL = scene.lightPos.xyz - p;
    let d2 = dot(toL, toL);
    let L = toL * inverseSqrt(d2);
    let cone = smoothstep(scene.lightColor.w, scene.lightParams.x, dot(-L, scene.lightDir.xyz));
    if (cone <= 0.0) { continue; }
    let lp = lightProj(p);
    var sh = 1.0;
    if (inLight(lp)) { sh = shadowTap(shadowO, lp) * mix(1.0 - scene.lightParams.w * 0.7, 1.0, shadowTap(shadowC, lp)); }
    let gobo = clamp(0.75 + 1.6 * textureSampleLevel(noiseTex, repS, lp.xy * 1.3, 2.0).a, 0.2, 1.6);
    let dens = 0.55 + 0.9 * saturate(0.5 + textureSampleLevel(noiseTex, repS, p.xz * 0.06 + vec2f(p.y * 0.05 + time * 0.004, time * 0.006), 2.0).a);
    let cth = dot(rd, -L);
    let phase = 0.35 + 0.65 * pow(saturate(cth * 0.5 + 0.5), 4.0) * 2.5;
    acc += scene.lightColor.rgb * (cone * sh * gobo * dens * phase * scene.lightDir.w / max(d2, 1.0));
  }
  return vec4f(acc * (dt * scene.post.x), 1.0);
}
`;

// ───────── post: bloom, grade, anti-aliasing ─────────
const WGSL_BLOOM_DOWN = WGSL_FULLSCREEN + /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
fn T(uv: vec2f) -> vec3f { return min(textureSampleLevel(src, smp, uv, 0.0).rgb, vec3f(48.0)); }
@fragment fn fs(in: FSO) -> @location(0) vec4f {
  let ts = 1.0 / vec2f(textureDimensions(src));
  let u = in.uv;
  let a = T(u + ts * vec2f(-2.0, -2.0)); let b = T(u + ts * vec2f(0.0, -2.0)); let c = T(u + ts * vec2f(2.0, -2.0));
  let d = T(u + ts * vec2f(-2.0, 0.0));  let e = T(u);                         let f = T(u + ts * vec2f(2.0, 0.0));
  let g = T(u + ts * vec2f(-2.0, 2.0));  let h = T(u + ts * vec2f(0.0, 2.0));  let i = T(u + ts * vec2f(2.0, 2.0));
  let j = T(u + ts * vec2f(-1.0, -1.0)); let k = T(u + ts * vec2f(1.0, -1.0));
  let l = T(u + ts * vec2f(-1.0, 1.0));  let m = T(u + ts * vec2f(1.0, 1.0));
  return vec4f(e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125, 1.0);
}
`;
const WGSL_BLOOM_UP = WGSL_FULLSCREEN + /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
fn T(uv: vec2f) -> vec3f { return textureSampleLevel(src, smp, uv, 0.0).rgb; }
@fragment fn fs(in: FSO) -> @location(0) vec4f {
  let ts = 1.0 / vec2f(textureDimensions(src));
  let u = in.uv;
  var s = T(u) * 4.0;
  s += (T(u + ts * vec2f(-1.0, 0.0)) + T(u + ts * vec2f(1.0, 0.0)) + T(u + ts * vec2f(0.0, -1.0)) + T(u + ts * vec2f(0.0, 1.0))) * 2.0;
  s += T(u + ts * vec2f(-1.0, -1.0)) + T(u + ts * vec2f(1.0, -1.0)) + T(u + ts * vec2f(-1.0, 1.0)) + T(u + ts * vec2f(1.0, 1.0));
  return vec4f(s / 16.0, 1.0);
}
`;
const WGSL_COMPOSITE = WGSL_FULLSCREEN + /* wgsl */ `
struct CP { a: vec4f, b: vec4f };   // a: exposure, bloom, vignette, chroma   b: saturation, grade, contrast, bloom levels
@group(0) @binding(0) var hdr: texture_2d<f32>;
@group(0) @binding(1) var shafts: texture_2d<f32>;
@group(0) @binding(2) var bloom: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;
@group(0) @binding(4) var<uniform> cp: CP;
fn aces(x: vec3f) -> vec3f {
  return saturate((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14));
}
@fragment fn fs(in: FSO) -> @location(0) vec4f {
  let uv = in.uv;
  let cc = uv - 0.5;
  let ca = cp.a.w * dot(cc, cc);
  var col = vec3f(textureSampleLevel(hdr, smp, uv + cc * ca, 0.0).r, textureSampleLevel(hdr, smp, uv, 0.0).g, textureSampleLevel(hdr, smp, uv - cc * ca, 0.0).b);
  // shafts are marched with per-pixel dither at half resolution: a 3×3 box removes the pattern
  let st = 1.0 / vec2f(textureDimensions(shafts));
  var sh = vec3f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) { sh += textureSampleLevel(shafts, smp, uv + st * vec2f(f32(x), f32(y)) * 1.2, 0.0).rgb; }
  }
  sh = sh / 9.0;
  col += sh;
  col += textureSampleLevel(bloom, smp, uv, 0.0).rgb * (cp.a.y / cp.b.w);
  col *= cp.a.x;
  // split-tone grade: cool shadows, warm highlights
  let lum = dot(col, vec3f(0.2126, 0.7152, 0.0722));
  let g = cp.b.y;
  col *= mix(vec3f(1.0), mix(vec3f(0.86, 1.0, 1.12), vec3f(1.1, 1.0, 0.88), smoothstep(0.02, 0.9, lum)), g);
  col = 0.18 * pow(max(col, vec3f(0.0)) / 0.18, vec3f(cp.b.z));   // contrast around mid grey, before the tone curve
  col = aces(col);
  let l2 = dot(col, vec3f(0.2126, 0.7152, 0.0722));
  col = saturate(mix(vec3f(l2), col, cp.b.x));
  col *= 1.0 - cp.a.z * smoothstep(0.25, 1.15, length(cc * vec2f(1.0, 0.82)) * 1.5);
  col = pow(col, vec3f(1.0 / 2.2));
  return vec4f(col, 1.0);
}
`;
const WGSL_FINAL = WGSL_FULLSCREEN + /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> fp: vec4f;   // x fxaa, y grain, z frame
fn S(uv: vec2f) -> vec3f { return textureSampleLevel(src, smp, uv, 0.0).rgb; }
@fragment fn fs(in: FSO) -> @location(0) vec4f {
  let ts = 1.0 / vec2f(textureDimensions(src));
  let uv = in.uv;
  var col = S(uv);
  if (fp.x > 0.5) {
    let lw = vec3f(0.299, 0.587, 0.114);
    let lNW = dot(S(uv + vec2f(-1.0, -1.0) * ts), lw);
    let lNE = dot(S(uv + vec2f(1.0, -1.0) * ts), lw);
    let lSW = dot(S(uv + vec2f(-1.0, 1.0) * ts), lw);
    let lSE = dot(S(uv + vec2f(1.0, 1.0) * ts), lw);
    let lM = dot(col, lw);
    let lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
    let lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
    var dir = vec2f(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
    let red = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
    dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), vec2f(-8.0), vec2f(8.0)) * ts;
    let A = 0.5 * (S(uv + dir * (1.0 / 3.0 - 0.5)) + S(uv + dir * (2.0 / 3.0 - 0.5)));
    let B = A * 0.5 + 0.25 * (S(uv - dir * 0.5) + S(uv + dir * 0.5));
    let lB = dot(B, lw);
    if (lB < lMin || lB > lMax) { col = A; } else { col = B; }
  }
  let n = fract(sin(dot(in.pos.xy + vec2f(fp.z * 17.0, fp.z * 29.0), vec2f(12.9898, 78.233))) * 43758.5453);
  col += (n - 0.5) * fp.y * (1.1 - dot(col, vec3f(0.333)));
  return vec4f(col, 1.0);
}
`;
