// 后期：半分辨率 SSAO → 合成（笔触勾线、颜料设色、长卷式设色→水墨→留白、宣纸纹理、灯火辉光、色调映射）
import * as THREE from 'three';
import { NOISE_GLSL } from './materials.js';

const FULLSCREEN_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export class Post {
  constructor(renderer, camera, mapHalf) {
    this.r = renderer;
    this.camera = camera;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.rt.depthTexture = new THREE.DepthTexture(4, 4);
    this.aoRT = new THREE.WebGLRenderTarget(2, 2, { type: THREE.UnsignedByteType, depthBuffer: false });
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);

    this.aoMat = new THREE.ShaderMaterial({
      uniforms: {
        tDepth: { value: this.rt.depthTexture }, uRes: { value: new THREE.Vector2(2, 2) },
        uProj: { value: camera.projectionMatrix }, uProjInv: { value: camera.projectionMatrixInverse },
        uRadius: { value: 0.45 },
      },
      depthTest: false, depthWrite: false, vertexShader: FULLSCREEN_VS,
      fragmentShader: /* glsl */`
        uniform sampler2D tDepth; uniform vec2 uRes; uniform mat4 uProj, uProjInv; uniform float uRadius;
        varying vec2 vUv;
        vec3 viewPos(vec2 uv){ float z = texture2D(tDepth, uv).r; vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          float z0 = texture2D(tDepth, vUv).r;
          if (z0 >= 1.0) { gl_FragColor = vec4(1.0); return; }
          vec3 P = viewPos(vUv);
          vec2 px = 1.0 / uRes;
          vec3 N = normalize(cross(viewPos(vUv + vec2(px.x, 0.0)) - P, viewPos(vUv + vec2(0.0, px.y)) - P));
          float rs = uRadius * uProj[1][1] / -P.z * 0.5;
          float aspect = uRes.y / uRes.x;
          float ang = hash(vUv * uRes) * 6.2832;
          float occ = 0.0;
          for (int i = 0; i < 12; i++) {
            float fi = float(i);
            float rr = (fi + 0.5) / 12.0;
            float a = ang + fi * 2.39996;
            vec2 off = vec2(cos(a) * aspect, sin(a)) * rr * rs;
            vec3 d = viewPos(vUv + off) - P;
            float dist = length(d);
            occ += max(dot(N, d / max(dist, 1e-4)) - 0.12, 0.0) * (1.0 - smoothstep(uRadius * 0.6, uRadius * 1.6, dist));
          }
          gl_FragColor = vec4(vec3(clamp(1.0 - occ / 12.0 * 1.8, 0.0, 1.0)), 1.0);
        }`,
    });

    this.u = {
      tColor: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture }, tAO: { value: this.aoRT.texture },
      uRes: { value: new THREE.Vector2(4, 4) }, uProjInv: { value: camera.projectionMatrixInverse }, uViewInv: { value: camera.matrixWorld },
      uInk: { value: 1 }, uPaint: { value: 1 }, uOil: { value: 0 }, uPR: { value: 1 }, uAO: { value: 1 }, uTime: { value: 0 }, uExposure: { value: 1 }, uNight: { value: 0 },
      uMapHalf: { value: mapHalf }, uPaper: { value: new THREE.Color(0.92, 0.88, 0.79) },
      uAnno: { value: 0 }, uFocus: { value: 24 }, uDof: { value: 0.8 }, uHaze: { value: new THREE.Color(0.75, 0.8, 0.85) }, tBloom: { value: null },
    };
    // 精绘的泛光：四分之一分辨率取亮部，横竖两遍高斯模糊
    this.bloomA = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });
    this.bloomB = this.bloomA.clone();
    this.u.tBloom.value = this.bloomA.texture;
    this.brightMat = new THREE.ShaderMaterial({
      uniforms: { tColor: { value: this.rt.texture }, uPx: { value: new THREE.Vector2(1, 1) } },
      depthTest: false, depthWrite: false, vertexShader: FULLSCREEN_VS,
      fragmentShader: /* glsl */`
        uniform sampler2D tColor; uniform vec2 uPx; varying vec2 vUv;
        void main(){
          vec3 c = (texture2D(tColor, vUv + uPx * vec2(-1.0, -1.0)).rgb + texture2D(tColor, vUv + uPx * vec2(1.0, -1.0)).rgb
                  + texture2D(tColor, vUv + uPx * vec2(-1.0, 1.0)).rgb + texture2D(tColor, vUv + uPx * vec2(1.0, 1.0)).rgb) * 0.25;
          float L = max(c.r, max(c.g, c.b));
          gl_FragColor = vec4(c * smoothstep(0.85, 1.6, L), 1.0);
        }`,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2(1, 0) } },
      depthTest: false, depthWrite: false, vertexShader: FULLSCREEN_VS,
      fragmentShader: /* glsl */`
        uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
        void main(){
          vec3 c = texture2D(tSrc, vUv).rgb * 0.227;
          c += (texture2D(tSrc, vUv + uDir * 1.38).rgb + texture2D(tSrc, vUv - uDir * 1.38).rgb) * 0.316;
          c += (texture2D(tSrc, vUv + uDir * 3.23).rgb + texture2D(tSrc, vUv - uDir * 3.23).rgb) * 0.07;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: this.u, depthTest: false, depthWrite: false, vertexShader: FULLSCREEN_VS,
      fragmentShader: /* glsl */`
        uniform sampler2D tColor, tDepth, tAO; uniform vec2 uRes; uniform mat4 uProjInv, uViewInv;
        uniform float uInk, uPaint, uOil, uTime, uExposure, uNight, uMapHalf, uPR, uAO; uniform vec3 uPaper;
        uniform float uAnno, uFocus, uDof; uniform vec3 uHaze; uniform sampler2D tBloom;
        // 油画：Kuwahara 滤波把画面聚成一块块笔触（四象限取方差最小者的均值）
        varying vec2 vUv;
        ${NOISE_GLSL}
        vec3 viewPos(vec2 uv){ float z = texture2D(tDepth, uv).r; vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
        float invD(vec2 uv){ return 1.0 / max(-viewPos(uv).z, 1e-4); }
        vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        void main(){
          vec2 px = 1.0 / uRes;
          vec2 sc = vUv * vec2(uRes.x / uRes.y, 1.0);
          // 手绘抖动：低频噪声轻微扭曲采样坐标
          vec2 wob = (vec2(tNoise(sc * 22.0 + 3.1), tNoise(sc * 22.0 + 7.7)) - 0.5) * px * 3.0 * uPaint;
          vec2 uv = vUv + wob;
          vec3 c = texture2D(tColor, uv).rgb;
          // 油画笔触已画在模型材质上（materials.js 的 brushPaint），这里不再做整屏滤镜
          float z = texture2D(tDepth, uv).r;
          bool sky = z >= 0.99999;
          vec3 V = viewPos(uv);
          vec3 W = (uViewInv * vec4(V, 1.0)).xyz;
          float dist = -V.z;
          float coc = 0.0;
          if (uAnno > 0.5) {
            // 景深：离焦点越远越虚，画面上下缘再加一点移轴虚化（微缩感）
            coc = sky ? 1.0 : clamp(abs(dist - uFocus) / (uFocus * 0.85) - 0.1, 0.0, 1.0);
            coc = max(coc, smoothstep(0.25, 0.52, abs(vUv.y - 0.5)) * 0.8) * uDof;
            if (coc > 0.03) {
              vec3 acc = c; float ws = 1.0;
              float rot = tHash(vUv * uRes) * 6.2832;
              for (int k = 0; k < 12; k++) {
                float a = float(k) * 2.39996 + rot, rr = sqrt((float(k) + 0.5) / 12.0);
                vec2 o = vec2(cos(a), sin(a)) * rr * coc * 4.5 * uPR * px;
                acc += texture2D(tColor, uv + o).rgb; ws += 1.0;
              }
              c = mix(c, acc / ws, min(1.0, coc * 1.6));
            } else {
              // 焦内轻微锐化
              vec3 nb = (texture2D(tColor, uv + vec2(px.x, 0.0)).rgb + texture2D(tColor, uv - vec2(px.x, 0.0)).rgb + texture2D(tColor, uv + vec2(0.0, px.y)).rgb + texture2D(tColor, uv - vec2(0.0, px.y)).rgb) * 0.25;
              c = max(c + (c - nb) * 0.35, 0.0);
            }
          }

          // 环境光遮蔽（简单模糊）
          vec2 apx = px * 2.0;
          float ao = (texture2D(tAO, uv).r * 2.0 + texture2D(tAO, uv + vec2(apx.x, 0.0)).r + texture2D(tAO, uv - vec2(apx.x, 0.0)).r
                    + texture2D(tAO, uv + vec2(0.0, apx.y)).r + texture2D(tAO, uv - vec2(0.0, apx.y)).r) / 6.0;
          if (!sky && uAO > 0.5) c *= mix(vec3(1.0), mix(uAnno > 0.5 ? vec3(0.36, 0.38, 0.42) : vec3(0.5, 0.56, 0.68), vec3(1.0), ao), uAnno > 0.5 ? 0.9 : 0.75);
          if (uAnno > 0.5) {
            c += texture2D(tBloom, vUv).rgb * 0.1;
            // 空气透视：远处、低处的地面泛起天色薄雾
            if (!sky) {
              float hz = (1.0 - exp(-max(dist - 22.0, 0.0) * 0.007)) * exp(-max(W.y, 0.0) * 0.12);
              c = mix(c, uHaze * 1.1, clamp(hz, 0.0, 0.75));
            }
          }

          // 辉光：灯笼与窗户
          // 只在夜里算（白天灯火不显眼）
          if (uNight > 0.02) {
            vec3 glow = vec3(0.0);
            float rot = tHash(vUv * uRes) * 6.2832;
            for (int k = 0; k < 8; k++) {
              float a = float(k) * 2.39996 + rot, r = 2.0 + float(k) * 1.3;
              glow += max(texture2D(tColor, vUv + vec2(cos(a), sin(a)) * r * px * uPR).rgb - 1.0, 0.0);
            }
            c += min(glow, vec3(6.0)) * 0.1 * uNight;
          }

          // 勾线：逆深度拉普拉斯，轮廓（不连续）粗重，转折（折角）轻细；线宽随噪声起伏
          float lw = 1.0 + (0.6 + 0.8 * tNoise(sc * 9.0)) * uPaint;
          float w0 = 1.0 / max(dist, 1e-4);
          float lap = abs(invD(uv + vec2(px.x * lw, 0.0)) + invD(uv - vec2(px.x * lw, 0.0)) + invD(uv + vec2(0.0, px.y * lw)) + invD(uv - vec2(0.0, px.y * lw)) - 4.0 * w0) / w0;
          float sil = smoothstep(0.02, 0.07, lap);
          float crease = smoothstep(0.0025, 0.009, lap) * 0.45 * uPaint;
          float fade = 1.0 - smoothstep(45.0, 110.0, dist);
          float dry = 0.55 + 0.45 * smoothstep(0.25, 0.6, tNoise(sc * vec2(60.0, 14.0)));
          float edge = max(sil, crease) * fade * mix(1.0, dry, uPaint) * uInk * (1.0 - uAnno * 0.8);

          vec3 raw = c;
          c = aces(c * uExposure);
          c = pow(c, vec3(1.0 / 2.2));
          if (sky) c = mix(c, raw, uPaint);

          if (uPaint > 0.5) {
            // 颜料设色：暗部偏石青，亮部偏暖，略降饱和，柔和分阶
            float L = dot(c, vec3(0.299, 0.587, 0.114));
            vec3 graded = c * mix(vec3(0.82, 0.92, 1.06), vec3(1.05, 1.0, 0.9), smoothstep(0.15, 0.75, L));
            graded = mix(vec3(L), graded, 0.8);
            float Lq = (floor(L * 5.0) + smoothstep(0.35, 0.65, fract(L * 5.0))) / 5.0;
            graded *= mix(1.0, Lq / max(L, 1e-3), 0.25);
            graded = pow(graded, vec3(0.84)) * mix(vec3(1.0), uPaper, 0.22) + uPaper * 0.035;
            float gran = tFbm(sc * 260.0);
            graded *= 1.0 - (gran - 0.5) * 0.16 * (1.0 - L);
            c = graded;
          }

          if (uAnno > 0.5) {
            // 纪元式调色：饱和、轻 S 曲线、暖高光冷暗部；地图外压暗
            float La = dot(c, vec3(0.2126, 0.7152, 0.0722));
            c = mix(vec3(La), c, 1.07);
            c = mix(c, c * c * (3.0 - 2.0 * c), 0.28);
            c *= mix(vec3(0.96, 0.99, 1.05), vec3(1.05, 1.01, 0.94), smoothstep(0.2, 0.8, La));
            if (!sky) {
              float dOutA = max(max(abs(W.x), abs(W.z)) - uMapHalf, 0.0) + (tNoise(W.xz * 0.15) - 0.5) * 4.0;
              c = mix(c, mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 0.6) * 0.72, smoothstep(1.0, 12.0, dOutA));
            }
          }
          vec3 ink = vec3(0.12, 0.11, 0.1);
          c = mix(c, ink, edge * 0.85 * (1.0 - uOil * 0.65));
          // 油画设色：饱和、暖光冷影、清漆泛黄；厚涂：沿明暗交界的浮雕高光
          if (uOil > 0.5 && !sky) {
            float Lo = dot(c, vec3(0.299, 0.587, 0.114));
            vec3 oil = mix(vec3(Lo), c, 1.08);
            oil *= mix(vec3(0.84, 0.88, 1.0), vec3(1.08, 1.0, 0.82), smoothstep(0.15, 0.8, Lo));
            oil = mix(oil, oil * vec3(1.04, 0.97, 0.84), 0.35); // 清漆泛黄
            oil = mix(oil, oil * oil * 1.35, 0.18);
            c = oil;
          }

          // 长卷构图：地图外渐入水墨，再淡入留白
          vec3 paper = mix(uPaper, vec3(0.13, 0.15, 0.21), uNight * 0.85);
          if (!sky && uOil > 0.5) {
            // 油画：地图外渐隐为暗赭色的画布底色，远处带大气透视
            float dOut = max(max(abs(W.x), abs(W.z)) - uMapHalf, 0.0) + (tNoise(W.xz * 0.15) - 0.5) * 4.0;
            vec3 umber = mix(vec3(0.33, 0.27, 0.19), vec3(0.08, 0.08, 0.12), uNight);
            c = mix(c, mix(c, umber, 0.55), smoothstep(1.0, 10.0, dOut));
            c = mix(c, umber * 0.85, smoothstep(9.0, 18.0, dOut));
            c = mix(c, c * 0.75 + vec3(0.12, 0.13, 0.15) * 0.4, smoothstep(50.0, 130.0, dist) * 0.6);
          }
          if (!sky && uPaint > 0.5) {
            float dOut = max(max(abs(W.x), abs(W.z)) - uMapHalf, 0.0);
            dOut += (tFbm(W.xz * 0.15) - 0.5) * 5.0;
            float washK = smoothstep(0.5, 6.0, dOut) * uPaint;
            float Lw = dot(c, vec3(0.299, 0.587, 0.114));
            vec3 wash = mix(ink * 1.3, paper * 0.96, smoothstep(0.08, 0.7, Lw));
            c = mix(c, wash, washK);
            c = mix(c, paper, smoothstep(7.0, 15.0, dOut) * uPaint);
            c = mix(c, paper, smoothstep(55.0, 140.0, dist) * 0.7 * uPaint);
          }

          // 画布：亚麻布纹（油画）
          if (uOil > 0.5) {
            vec2 wv = vUv * uRes / 2.2;
            float weave = (0.5 + 0.5 * sin(wv.x * 3.1416)) * (0.5 + 0.5 * sin(wv.y * 3.1416));
            c *= 0.965 + 0.06 * weave + (tHash(floor(wv)) - 0.5) * 0.03;
            vec2 q2 = vUv - 0.5;
            c *= 1.0 - dot(q2, q2) * 0.45;
          }
          // 宣纸纹理与卷轴暗角
          if (uPaint > 0.5) {
            float fiber = tFbm(sc * vec2(420.0, 90.0)) * 0.6 + tFbm(sc * vec2(80.0, 300.0)) * 0.4;
            c *= 0.95 + 0.07 * fiber;
          }
          vec2 q = vUv - 0.5;
          c *= 1.0 - dot(q, q) * mix(mix(0.55, 0.4, uPaint), 0.3, uAnno);
          c = mix(c, c * vec3(1.0, 0.97, 0.9), smoothstep(0.15, 0.5, length(q)) * 0.5 * uPaint);
          c += (tHash(vUv * uRes + fract(uTime) * 91.0) - 0.5) * 0.015;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
  }

  // 低画质关掉多重采样抗锯齿
  setSamples(n) {
    if (this.rt.samples === n) return;
    this.rt.samples = n;
    this.rt.dispose();
  }

  setSize(w, h, pr = 1) {
    this.u.uPR.value = pr;
    this.rt.setSize(w, h);
    const aw = Math.max(1, Math.floor(w / 2)), ah = Math.max(1, Math.floor(h / 2));
    this.aoRT.setSize(aw, ah);
    this.aoMat.uniforms.uRes.value.set(aw, ah);
    this.u.uRes.value.set(w, h);
    const bw = Math.max(1, Math.floor(w / 4)), bh = Math.max(1, Math.floor(h / 4));
    this.bloomA.setSize(bw, bh); this.bloomB.setSize(bw, bh);
    this.brightMat.uniforms.uPx.value.set(1 / w, 1 / h);
    this.bloomPx = new THREE.Vector2(1 / bw, 1 / bh);
  }

  render(scene) {
    const r = this.r;
    r.setRenderTarget(this.rt);
    r.render(scene, this.camera);
    this.u.uAO.value = this.ao === false ? 0 : 1;
    if (this.ao !== false) {
      this.quad.material = this.aoMat;
      r.setRenderTarget(this.aoRT);
      r.render(this.scene, this.cam);
    }
    if (this.u.uAnno.value > 0.5 && this.bloomPx) {
      this.quad.material = this.brightMat; r.setRenderTarget(this.bloomA); r.render(this.scene, this.cam);
      this.quad.material = this.blurMat;
      this.blurMat.uniforms.tSrc.value = this.bloomA.texture; this.blurMat.uniforms.uDir.value.set(this.bloomPx.x, 0);
      r.setRenderTarget(this.bloomB); r.render(this.scene, this.cam);
      this.blurMat.uniforms.tSrc.value = this.bloomB.texture; this.blurMat.uniforms.uDir.value.set(0, this.bloomPx.y);
      r.setRenderTarget(this.bloomA); r.render(this.scene, this.cam);
    }
    this.quad.material = this.compMat;
    r.setRenderTarget(null);
    r.render(this.scene, this.cam);
  }
}
