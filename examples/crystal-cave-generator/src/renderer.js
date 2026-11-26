// ───────────────────────── WebGPU renderer ─────────────────────────
const SCENE_FIELDS = [['lightViewProj', 16], ['lightPos', 4], ['lightDir', 4], ['lightColor', 4], ['lightParams', 4], ['ambient', 4], ['fog', 4], ['water', 4], ['waterAbs', 4], ['waterScat', 4], ['caveC', 4], ['caveR', 4], ['rockA', 4], ['rockB', 4], ['optics', 4], ['optics2', 4], ['optics3', 4], ['post', 4], ['post2', 4], ['hue0', 4], ['hue1', 4], ['hue2', 4], ['pointCount', 4], ['pointPos', 32], ['pointCol', 32]];
const SCENE_OFF = {};
let SCENE_SIZE = 0;
for (const [n, s] of SCENE_FIELDS) { SCENE_OFF[n] = SCENE_SIZE; SCENE_SIZE += s; }
const HDR = 'rgba16float', DEPTH = 'depth32float';
const ENV_SIZE = 256, BLOOM_LEVELS = 6;

class Renderer {
  constructor(canvas, onError) { this.canvas = canvas; this.onError = onError || (() => {}); this.w = 0; this.h = 0; this.frame = 0; this.staticDirty = true; this.geo = null; }

  async init() {
    if (!navigator.gpu) throw new Error('nogpu');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('noadapter');
    const dev = (this.dev = await adapter.requestDevice());
    dev.addEventListener('uncapturederror', (e) => this.onError(e.error.message));
    dev.lost.then((i) => { if (i.reason !== 'destroyed') this.onError('The GPU device was lost. Reload the page to restart the renderer.'); });
    this.ctx = this.canvas.getContext('webgpu');
    this.fmt = navigator.gpu.getPreferredCanvasFormat();
    this.ctx.configure({ device: dev, format: this.fmt, alphaMode: 'opaque' });

    this.sRep = dev.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 });
    this.sClamp = dev.createSampler({ addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', magFilter: 'linear', minFilter: 'linear' });
    this.sCmp = dev.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });

    // noise texture
    const mips = makeNoiseTexture(512);
    this.noise = dev.createTexture({ size: [512, 512], format: HDR, mipLevelCount: mips.length, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    mips.forEach((m, i) => dev.queue.writeTexture({ texture: this.noise, mipLevel: i }, m.data, { bytesPerRow: m.size * 8 }, [m.size, m.size]));

    const U = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    const ubo = (floats) => dev.createBuffer({ size: floats * 4, usage: U });
    this.uScene = ubo(SCENE_SIZE);
    this.sceneData = new Float32Array(SCENE_SIZE);
    this.uView = { main: ubo(44), mirror: ubo(44), light: ubo(44), cube: [0, 1, 2, 3, 4, 5].map(() => ubo(44)) };
    this.uPass = [0, 1, 2].map(() => ubo(4));
    this.uComp = ubo(8);
    this.uFinal = ubo(4);

    const V = GPUShaderStage.VERTEX, F = GPUShaderStage.FRAGMENT;
    const tex = (binding, sampleType = 'float', viewDimension = '2d') => ({ binding, visibility: F, texture: { sampleType, viewDimension } });
    this.L0 = dev.createBindGroupLayout({ entries: [
      { binding: 0, visibility: V | F, buffer: { type: 'uniform' } },
      { binding: 1, visibility: V | F, buffer: { type: 'uniform' } },
      tex(2), { binding: 3, visibility: F, sampler: { type: 'filtering' } },
      tex(4, 'depth'), tex(5, 'depth'), { binding: 6, visibility: F, sampler: { type: 'comparison' } },
      tex(7, 'float', 'cube'), { binding: 8, visibility: F, sampler: { type: 'filtering' } },
    ] });
    this.LS = dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: V, buffer: { type: 'uniform' } }] });
    this.LC = dev.createBindGroupLayout({ entries: [
      { binding: 0, visibility: F, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: F, buffer: { type: 'read-only-storage' } },
      tex(2), tex(3), { binding: 4, visibility: F, buffer: { type: 'uniform' } }, tex(5, 'depth'), tex(6),
    ] });
    this.LW = dev.createBindGroupLayout({ entries: [tex(0), tex(1, 'depth'), tex(2)] });
    this.LD = dev.createBindGroupLayout({ entries: [tex(0, 'depth')] });

    await this.makePipelines();

    // 1×1 stand-ins for bindings a pass must not read
    this.dummyCube = dev.createTexture({ size: [1, 1, 6], format: HDR, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
    this.dummy2D = dev.createTexture({ size: [1, 1], format: HDR, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
    this.dummyDepth = dev.createTexture({ size: [1, 1], format: DEPTH, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
    this.env = dev.createTexture({ size: [ENV_SIZE, ENV_SIZE, 6], format: HDR, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
    this.envDepth = dev.createTexture({ size: [ENV_SIZE, ENV_SIZE], format: DEPTH, usage: GPUTextureUsage.RENDER_ATTACHMENT });
    this.setShadowSize(2048);
  }

  async makePipelines() {
    const dev = this.dev;
    const mod = async (code, label) => {
      const m = dev.createShaderModule({ code, label });
      const info = await m.getCompilationInfo();
      const errs = info.messages.filter((x) => x.type === 'error');
      if (errs.length) throw new Error('Shader "' + label + '" failed to compile: ' + errs.map((e) => e.lineNum + ':' + e.linePos + ' ' + e.message).join(' | '));
      return m;
    };
    const [mDepth, mOpaque, mCrystal, mWater, mShafts, mDown, mUp, mComp, mFinal] = await Promise.all([
      mod(WGSL_DEPTH, 'depth'), mod(WGSL_OPAQUE, 'rock'), mod(WGSL_CRYSTAL, 'crystal'), mod(WGSL_WATER, 'water'), mod(WGSL_SHAFTS, 'shafts'),
      mod(WGSL_BLOOM_DOWN, 'bloom-down'), mod(WGSL_BLOOM_UP, 'bloom-up'), mod(WGSL_COMPOSITE, 'composite'), mod(WGSL_FINAL, 'final'),
    ]);
    const bufPos = [{ arrayStride: 28, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }];
    const bufRock = [{ arrayStride: 28, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'float32' }] }];
    const bufCrystal = [{ arrayStride: 28, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'uint32' }] }];
    const pl = (...l) => dev.createPipelineLayout({ bindGroupLayouts: l });
    const hdrTarget = [{ format: HDR }];
    const depth = (compare = 'less', write = true) => ({ format: DEPTH, depthCompare: compare, depthWriteEnabled: write });

    this.pShadow = dev.createRenderPipeline({ layout: pl(this.LS), vertex: { module: mDepth, entryPoint: 'vs', buffers: bufPos }, primitive: { cullMode: 'none' }, depthStencil: { ...depth(), depthBias: 2, depthBiasSlopeScale: 1.5 } });
    const rock = (frontFace) => dev.createRenderPipeline({ layout: pl(this.L0), vertex: { module: mOpaque, entryPoint: 'vs', buffers: bufRock }, fragment: { module: mOpaque, entryPoint: 'fs', targets: hdrTarget }, primitive: { cullMode: 'back', frontFace }, depthStencil: depth() });
    this.pRock = rock('ccw');
    this.pRockFlip = rock('cw');
    const crystal = (frontFace, compare, frag = true) => dev.createRenderPipeline({
      layout: pl(this.L0, this.LC), vertex: { module: mCrystal, entryPoint: 'vs', buffers: bufCrystal },
      ...(frag ? { fragment: { module: mCrystal, entryPoint: 'fs', targets: hdrTarget } } : {}),
      primitive: { cullMode: 'back', frontFace }, depthStencil: depth(compare),
    });
    this.pCrystalPre = crystal('ccw', 'less', false);
    this.pCrystalNear = crystal('ccw', 'less-equal');
    this.pCrystalFar = crystal('ccw', 'greater');
    this.pCrystalFlip = crystal('cw', 'less');
    this.pWater = dev.createRenderPipeline({ layout: pl(this.L0, this.LW), vertex: { module: mWater, entryPoint: 'vs' }, fragment: { module: mWater, entryPoint: 'fs', targets: hdrTarget }, primitive: { cullMode: 'none' }, depthStencil: depth('less', false) });
    this.pShafts = dev.createRenderPipeline({ layout: pl(this.L0, this.LD), vertex: { module: mShafts, entryPoint: 'vs' }, fragment: { module: mShafts, entryPoint: 'fs', targets: hdrTarget } });
    const post = (m, format, blend) => dev.createRenderPipeline({ layout: 'auto', vertex: { module: m, entryPoint: 'vs' }, fragment: { module: m, entryPoint: 'fs', targets: [{ format, ...(blend ? { blend } : {}) }] } });
    const add = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
    this.pDown = post(mDown, HDR);
    this.pUp = post(mUp, HDR, add);
    this.pComp = post(mComp, 'rgba8unorm');
    this.pFinal = post(mFinal, this.fmt);
  }

  setShadowSize(s) {
    if (this.shadowSize === s) return;
    this.shadowSize = s;
    const mk = () => this.dev.createTexture({ size: [s, s], format: DEPTH, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
    if (this.shO) { this.shO.destroy(); this.shC.destroy(); }
    this.shO = mk(); this.shC = mk();
    this.staticDirty = true;
    this.makeFrameGroups();
  }

  // group 0 for each viewpoint
  makeFrameGroups() {
    const dev = this.dev;
    const g0 = (view, env) => dev.createBindGroup({ layout: this.L0, entries: [
      { binding: 0, resource: { buffer: view } }, { binding: 1, resource: { buffer: this.uScene } },
      { binding: 2, resource: this.noise.createView() }, { binding: 3, resource: this.sRep },
      { binding: 4, resource: this.shO.createView() }, { binding: 5, resource: this.shC.createView() }, { binding: 6, resource: this.sCmp },
      { binding: 7, resource: env.createView({ dimension: 'cube' }) }, { binding: 8, resource: this.sClamp },
    ] });
    this.gMain = g0(this.uView.main, this.env);
    this.gMirror = g0(this.uView.mirror, this.env);
    this.gCube = this.uView.cube.map((b) => g0(b, this.dummyCube));
    this.gLight = dev.createBindGroup({ layout: this.LS, entries: [{ binding: 0, resource: { buffer: this.uView.light } }] });
  }

  setGeometry(g) {
    const dev = this.dev, old = this.geo;
    const buf = (data, usage) => { const b = dev.createBuffer({ size: Math.max(16, (data.byteLength + 3) & ~3), usage: usage | GPUBufferUsage.COPY_DST }); dev.queue.writeBuffer(b, 0, data); return b; };
    // g.opaque is null when only the crystals changed: the rock buffers stay
    const rock = g.opaque ? { rockV: buf(g.opaque.v, GPUBufferUsage.VERTEX), rockI: buf(g.opaque.i, GPUBufferUsage.INDEX), rockN: g.opaque.i.length } : { rockV: old.rockV, rockI: old.rockI, rockN: old.rockN };
    this.geo = {
      ...rock,
      cryV: buf(g.crystals.vbuf, GPUBufferUsage.VERTEX), cryN: g.crystals.vertCount, cryOpaqueN: g.crystals.opaqueVerts,
      hdr: buf(g.crystals.hdr, GPUBufferUsage.STORAGE), planes: buf(g.crystals.planes, GPUBufferUsage.STORAGE),
    };
    if (old) setTimeout(() => { for (const k of g.opaque ? ['rockV', 'rockI', 'cryV', 'hdr', 'planes'] : ['cryV', 'hdr', 'planes']) old[k].destroy(); }, 200);
    this.staticDirty = true;
    if (this.w) this.makeTargetGroups();
  }

  resize(w, h) {
    w = Math.max(8, w | 0); h = Math.max(8, h | 0);
    if (w === this.w && h === this.h) return;
    const dev = this.dev;
    for (const t of this.targets || []) t.destroy();
    this.targets = [];
    const mk = (W, H, format, usage) => { const t = dev.createTexture({ size: [W, H], format, usage }); this.targets.push(t); return t; };
    const RT = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, CP = GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST;
    this.w = w; this.h = h;
    const hw = Math.max(4, w >> 1), hh = Math.max(4, h >> 1);
    this.hw = hw; this.hh = hh;
    this.tA = mk(w, h, HDR, RT | CP); this.tBG = mk(w, h, HDR, RT | CP); this.tF = mk(w, h, HDR, RT | CP); this.tC = mk(w, h, HDR, RT | CP);
    this.tD = mk(w, h, DEPTH, RT | CP); this.tD2 = mk(w, h, DEPTH, RT | CP); this.tDfar = mk(w, h, DEPTH, RT);
    this.tRefl = mk(hw, hh, HDR, RT); this.tReflD = mk(hw, hh, DEPTH, RT);
    this.tShafts = mk(hw, hh, HDR, RT);
    this.tLDR = mk(w, h, 'rgba8unorm', RT);
    this.bloom = [];
    for (let i = 0, bw = hw, bh = hh; i < BLOOM_LEVELS; i++) { this.bloom.push(mk(bw, bh, HDR, RT)); bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); }
    this.v = {};
    for (const k of ['tA', 'tBG', 'tF', 'tC', 'tD', 'tD2', 'tDfar', 'tRefl', 'tReflD', 'tShafts', 'tLDR']) this.v[k] = this[k].createView();
    this.vBloom = this.bloom.map((t) => t.createView());
    if (this.geo) this.makeTargetGroups();
  }

  makeTargetGroups() {
    const dev = this.dev, v = this.v, geo = this.geo;
    const d2 = this.dummy2D.createView(), dd = this.dummyDepth.createView();
    const cg = (scene, bg, pass, depth, refl) => dev.createBindGroup({ layout: this.LC, entries: [
      { binding: 0, resource: { buffer: geo.hdr } }, { binding: 1, resource: { buffer: geo.planes } },
      { binding: 2, resource: scene }, { binding: 3, resource: bg }, { binding: 4, resource: { buffer: this.uPass[pass] } },
      { binding: 5, resource: depth }, { binding: 6, resource: refl },
    ] });
    this.gcMirror = cg(d2, d2, 0, dd, d2);
    this.gcFar = cg(v.tBG, v.tBG, 1, v.tD2, v.tRefl);
    this.gcNear = cg(v.tF, v.tBG, 2, v.tD2, v.tRefl);
    this.gWater = dev.createBindGroup({ layout: this.LW, entries: [{ binding: 0, resource: v.tA }, { binding: 1, resource: v.tD2 }, { binding: 2, resource: v.tRefl }] });
    this.gShafts = dev.createBindGroup({ layout: this.LD, entries: [{ binding: 0, resource: v.tD }] });
    const g = (p, entries) => dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: entries.map((resource, binding) => ({ binding, resource })) });
    this.gDown = this.bloom.map((_, i) => g(this.pDown, [i === 0 ? v.tC : this.vBloom[i - 1], this.sClamp]));
    this.gUp = this.bloom.map((_, i) => g(this.pUp, [this.vBloom[i], this.sClamp]));
    this.gComp = g(this.pComp, [v.tC, v.tShafts, this.vBloom[0], this.sClamp, { buffer: this.uComp }]);
    this.gFinal = g(this.pFinal, [v.tLDR, this.sClamp, { buffer: this.uFinal }]);
  }

  writeView(buf, vp, pos, mode, near, far, w, h, tanY) {
    const d = new Float32Array(44);
    d.set(vp, 0); d.set(invert4(vp), 16);
    d.set([pos[0], pos[1], pos[2], 0], 32);
    d.set([mode, near, far, (2 * tanY) / h], 36);
    d.set([w, h, 1 / w, 1 / h], 40);
    this.dev.queue.writeBuffer(buf, 0, d);
  }
  setScene(name, arr) { this.sceneData.set(arr, SCENE_OFF[name]); }

  // P: parameters, cam: {pos, r, u, f, tanY}, gen: generated world, q: quality settings
  render(P, cam, gen, time, q) {
    const dev = this.dev, cave = gen.cave, S = (n, a) => this.setScene(n, a);
    if (!this.w || !this.geo) return;
    this.frame++;

    // ---- light ----
    const az = rad(P.lightAz), elv = rad(P.lightEl);
    const dL = [Math.cos(elv) * Math.sin(az), Math.sin(elv), Math.cos(elv) * Math.cos(az)];
    const lp = v3.madd(cave.C, dL, cave.radius(dL[0], dL[1], dL[2]) * 0.94);
    const target = [0, 0.5 + P.hero * 0.22, 0];
    const lf = v3.norm(v3.sub(target, lp)), refD = v3.len(v3.sub(target, lp));
    const lr = v3.norm(v3.cross(lf, Math.abs(lf[1]) > 0.98 ? [1, 0, 0] : [0, 1, 0])), lu = v3.cross(lr, lf);
    const outer = rad(P.beam) * 0.5, lTan = Math.tan(Math.min(outer + 0.05, 1.4));
    const lvp = vpFromBasis(lp, lr, lu, lf, lTan, 1, 0.8, cave.R * 3.2);
    const lcol = v3.mul(kelvin(P.kelvin), P.lightInt);
    const amb = v3.mul(v3.mix([0.5, 0.62, 0.8], kelvin(P.kelvin), 0.35), P.ambient);
    S('lightViewProj', lvp);
    S('lightPos', [...lp, P.opening]);
    S('lightDir', [...lf, refD * refD]);
    S('lightColor', [...lcol, Math.cos(outer)]);
    S('lightParams', [Math.cos(outer * 0.5), 0.00035, 1 / this.shadowSize, 0.55]);
    S('ambient', [...amb, P.caustics]);
    S('fog', [...v3.add(v3.mul(amb, 0.6), v3.mul(lcol, 0.003)), P.fog]);
    S('water', [0, P.waveH, P.waveScale, P.flow]);
    const wt = WATER_TINTS[P.waterTint].c;
    S('waterAbs', [...wt.map((c) => -Math.log(c) / P.clarity), 0.55 / P.clarity]);
    S('waterScat', [...v3.mul(wt, 0.16), P.drips]);
    S('caveC', [...cave.C, -P.poolDepth * 0.4]);
    S('caveR', [...cave.radii, time]);
    const rk = ROCKS[P.rock];
    S('rockA', [...rk.a, P.wetness]);
    S('rockB', [...rk.b, 0.2]);
    S('optics', [P.ior, P.dispersion, P.absorb, P.veils]);
    S('optics2', [P.striation, P.bevel, P.glow, P.irid]);
    S('optics3', [P.milk, 3.0, P.caustics > 0 ? 1.2 + 2.2 * P.caustics : 0, 1.0]);
    S('post', [P.shafts * 0.0034, q.shaftSteps, 2.6, 0]);
    S('post2', [this.frame, 0, 0, 0]);
    const ch = Math.cos(rad(P.hue)), sh = Math.sin(rad(P.hue)), k1 = (1 - ch) / 3, k2 = Math.sqrt(1 / 3) * sh;
    S('hue0', [ch + k1, k1 - k2, k1 + k2, 0]); S('hue1', [k1 + k2, ch + k1, k1 - k2, 0]); S('hue2', [k1 - k2, k1 + k2, ch + k1, 0]);
    const pl = P.glow > 0.01 ? gen.lights : [];
    S('pointCount', [pl.length, cave.poolRadius, (P.seed % 97) * 0.13, 0]);
    pl.forEach((l, i) => {
      this.sceneData.set([...l.p, l.size * 2.4 + 2.5], SCENE_OFF.pointPos + i * 4);
      const m = Math.max(...l.col);
      this.sceneData.set([...v3.mul(l.col, (P.glow * (0.6 + l.size) * 1.6) / m), 0], SCENE_OFF.pointCol + i * 4);
    });
    dev.queue.writeBuffer(this.uScene, 0, this.sceneData);

    // ---- views ----
    const near = 0.06, far = cave.R * 4, aspect = this.w / this.h;
    this.writeView(this.uView.main, vpFromBasis(cam.pos, cam.r, cam.u, cam.f, cam.tanY, aspect, near, far), cam.pos, 0, near, far, this.w, this.h, cam.tanY);
    const mir = (a) => [a[0], -a[1], a[2]];
    const mpos = mir(cam.pos);
    this.writeView(this.uView.mirror, vpFromBasis(mpos, mir(cam.r), mir(cam.u), mir(cam.f), cam.tanY, aspect, near, far), mpos, 1, near, far, this.hw, this.hh, cam.tanY);
    dev.queue.writeBuffer(this.uPass[0], 0, new Float32Array([0, Math.min(q.bounces, 3), 0, 0]));
    dev.queue.writeBuffer(this.uPass[1], 0, new Float32Array([1, Math.min(q.bounces, 2), 0, 0]));
    dev.queue.writeBuffer(this.uPass[2], 0, new Float32Array([2, q.bounces, q.dispersion ? 1 : 0, 0]));
    dev.queue.writeBuffer(this.uComp, 0, new Float32Array([P.exposure, P.bloom, P.vignette, P.chroma, P.saturation, P.grade, P.contrast, BLOOM_LEVELS]));
    dev.queue.writeBuffer(this.uFinal, 0, new Float32Array([P.fxaa ? 1 : 0, P.grain, this.frame % 64, 0]));

    const enc = dev.createCommandEncoder();
    const geo = this.geo;
    const drawRock = (p) => { p.setVertexBuffer(0, geo.rockV); p.setIndexBuffer(geo.rockI, 'uint32'); p.drawIndexed(geo.rockN); };
    const drawCrystals = (p) => { if (geo.cryN) { p.setVertexBuffer(0, geo.cryV); p.draw(geo.cryN); } };
    const colorAtt = (view, load = false, clear = [0, 0, 0, 0]) => ({ view, loadOp: load ? 'load' : 'clear', storeOp: 'store', clearValue: clear });
    const depthAtt = (view, load = false, clear = 1) => ({ view, depthLoadOp: load ? 'load' : 'clear', depthStoreOp: 'store', depthClearValue: clear });

    // ---- static: shadow maps and environment probe ----
    if (this.staticDirty) {
      this.staticDirty = false;
      this.writeView(this.uView.light, lvp, lp, 0, 0.8, cave.R * 3.2, this.shadowSize, this.shadowSize, lTan);
      // opaque map: rock plus metal and stone solids; the second map holds the transparent crystals, which only tint the light
      const nO = geo.cryOpaqueN, nT = geo.cryN - nO;
      for (const [texture, first, n, rock] of [[this.shO, 0, nO, true], [this.shC, nO, nT, false]]) {
        const p = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: depthAtt(texture.createView()) });
        p.setPipeline(this.pShadow); p.setBindGroup(0, this.gLight);
        if (rock) drawRock(p);
        if (n > 0) { p.setVertexBuffer(0, geo.cryV); p.draw(n, 1, first); }
        p.end();
      }
      const CUBE = [[[0, 0, -1], [0, 1, 0], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]]];
      CUBE.forEach(([r, u, f], i) => {
        this.writeView(this.uView.cube[i], vpFromBasis(cave.C, r, u, f, 1, 1, 0.1, far), cave.C, 2, 0.1, far, ENV_SIZE, ENV_SIZE, 1);
        const p = enc.beginRenderPass({ colorAttachments: [colorAtt(this.env.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }))], depthStencilAttachment: depthAtt(this.envDepth.createView()) });
        p.setPipeline(this.pRockFlip); p.setBindGroup(0, this.gCube[i]); drawRock(p); p.end();
      });
    }

    const v = this.v;
    const full = [this.w, this.h];
    // ---- planar reflection ----
    {
      const p = enc.beginRenderPass({ colorAttachments: [colorAtt(v.tRefl)], depthStencilAttachment: depthAtt(v.tReflD) });
      p.setBindGroup(0, this.gMirror);
      p.setPipeline(this.pRockFlip); drawRock(p);
      p.setPipeline(this.pCrystalFlip); p.setBindGroup(1, this.gcMirror); drawCrystals(p);
      p.end();
    }
    // ---- rock ----
    {
      const p = enc.beginRenderPass({ colorAttachments: [colorAtt(v.tA)], depthStencilAttachment: depthAtt(v.tD) });
      p.setPipeline(this.pRock); p.setBindGroup(0, this.gMain); drawRock(p); p.end();
    }
    enc.copyTextureToTexture({ texture: this.tD }, { texture: this.tD2 }, full);
    enc.copyTextureToTexture({ texture: this.tA }, { texture: this.tBG }, full);
    // ---- water over rock ----
    {
      const p = enc.beginRenderPass({ colorAttachments: [colorAtt(v.tBG, true)], depthStencilAttachment: depthAtt(v.tD, true) });
      p.setPipeline(this.pWater); p.setBindGroup(0, this.gMain); p.setBindGroup(1, this.gWater); p.draw(6); p.end();
    }
    // ---- crystals: far layer, then near layer refracting it ----
    enc.copyTextureToTexture({ texture: this.tBG }, { texture: this.tF }, full);
    if (q.layers > 1) {
      const p = enc.beginRenderPass({ colorAttachments: [colorAtt(v.tF, true)], depthStencilAttachment: depthAtt(v.tDfar, false, 0) });
      p.setPipeline(this.pCrystalFar); p.setBindGroup(0, this.gMain); p.setBindGroup(1, this.gcFar); drawCrystals(p); p.end();
    }
    {
      const p = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: depthAtt(v.tD, true) });
      p.setPipeline(this.pCrystalPre); p.setBindGroup(0, this.gMain); p.setBindGroup(1, this.gcNear); drawCrystals(p); p.end();
    }
    enc.copyTextureToTexture({ texture: this.tF }, { texture: this.tC }, full);
    {
      const p = enc.beginRenderPass({ colorAttachments: [colorAtt(v.tC, true)], depthStencilAttachment: depthAtt(v.tD, true) });
      p.setPipeline(this.pCrystalNear); p.setBindGroup(0, this.gMain); p.setBindGroup(1, this.gcNear); drawCrystals(p); p.end();
    }
    // ---- light shafts ----
    {
      const p = enc.beginRenderPass({ colorAttachments: [colorAtt(v.tShafts)] });
      if (P.shafts > 0.001) { p.setPipeline(this.pShafts); p.setBindGroup(0, this.gMain); p.setBindGroup(1, this.gShafts); p.draw(3); }
      p.end();
    }
    // ---- bloom ----
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      const p = enc.beginRenderPass({ colorAttachments: [colorAtt(this.vBloom[i])] });
      p.setPipeline(this.pDown); p.setBindGroup(0, this.gDown[i]); p.draw(3); p.end();
    }
    for (let i = BLOOM_LEVELS - 1; i > 0; i--) {
      const p = enc.beginRenderPass({ colorAttachments: [colorAtt(this.vBloom[i - 1], true)] });
      p.setPipeline(this.pUp); p.setBindGroup(0, this.gUp[i]); p.draw(3); p.end();
    }
    // ---- grade, then anti-alias to the canvas ----
    {
      const p = enc.beginRenderPass({ colorAttachments: [colorAtt(v.tLDR)] });
      p.setPipeline(this.pComp); p.setBindGroup(0, this.gComp); p.draw(3); p.end();
    }
    {
      const p = enc.beginRenderPass({ colorAttachments: [colorAtt(this.captureView || this.ctx.getCurrentTexture().createView())] });
      p.setPipeline(this.pFinal); p.setBindGroup(0, this.gFinal); p.draw(3); p.end();
    }
    dev.queue.submit([enc.finish()]);
  }

  // Render one frame into an offscreen texture and read it back as RGBA pixels.
  async capture(P, cam, gen, time, q) {
    const dev = this.dev, w = this.w, h = this.h;
    const tex = dev.createTexture({ size: [w, h], format: this.fmt, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    this.captureView = tex.createView();
    try { this.render(P, cam, gen, time, q); } finally { this.captureView = null; }
    const bpr = Math.ceil((w * 4) / 256) * 256;
    const buf = dev.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = dev.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [w, h]);
    dev.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(buf.getMappedRange()), data = new Uint8ClampedArray(w * h * 4), bgra = this.fmt.startsWith('bgra');
    for (let y = 0; y < h; y++) {
      const row = src.subarray(y * bpr, y * bpr + w * 4), o = y * w * 4;
      if (!bgra) data.set(row, o);
      else for (let x = 0; x < w * 4; x += 4) { data[o + x] = row[x + 2]; data[o + x + 1] = row[x + 1]; data[o + x + 2] = row[x]; }
    }
    for (let i = 3; i < data.length; i += 4) data[i] = 255;
    buf.unmap(); buf.destroy(); tex.destroy();
    return { data, w, h };
  }
}
