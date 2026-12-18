/* 360 rendering for the presenter prototype.
 *
 * Panoramas are equirectangular (2:1), the format every 360 camera writes.
 * One WebGL context renders every view (the tablet's and each TV preview) and
 * copies the result into that view's 2D canvas. Browsers cap live WebGL
 * contexts at around 16, and a room can show seven views at once, so a
 * context per canvas would start losing them.
 *
 * The real TV app will draw the same projection natively; this file exists so
 * the tablet shows exactly what each TV will show.
 */
'use strict';

const Pano = (() => {
  const W = 2048, H = 1024;
  const sources = new Map(); // key -> canvas holding the equirectangular image

  function seeded(seed) {
    let s = seed;
    return () => (s = (s * 9301 + 49297) % 233280) / 233280;
  }

  // Draws something at x and, if it is near an edge, again one width over,
  // so shapes that straddle the left/right seam stay whole.
  function wrapDraw(x, r, fn) {
    fn(x);
    if (x - r < 0) fn(x + W);
    if (x + r > W) fn(x - W);
  }

  const PALETTES = {
    day: {
      sky: ['#1b4b8a', '#4f97d4', '#bfe0f1'], sun: '#fff7da', sunGlow: 'rgba(255,240,200,',
      cloud: 'rgba(255,255,255,', far: '#87a2bb', near: '#58728c', hills: '#3f6131',
      ground: ['#4e7034', '#2c4220', '#1a2814'], water: '#3d79b0', waterHi: 'rgba(255,255,255,.25)',
      tree: '#22391a', roof: '#a8432f', wall: '#e9dcc4', label: 'rgba(255,255,255,.92)', stars: 0, lights: 0
    },
    dusk: {
      sky: ['#0f1536', '#5d3a78', '#f2946a'], sun: '#ffd79a', sunGlow: 'rgba(255,170,110,',
      cloud: 'rgba(255,180,160,', far: '#594a7a', near: '#392d55', hills: '#251c38',
      ground: ['#2a2238', '#17121f', '#0c0a11'], water: '#4f3f80', waterHi: 'rgba(255,200,160,.3)',
      tree: '#120d1a', roof: '#1d1626', wall: '#2c2338', label: 'rgba(255,230,210,.92)', stars: 160, lights: 1
    }
  };

  function generate(kind) {
    const p = PALETTES[kind] || PALETTES.day;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const rnd = seeded(kind === 'dusk' ? 41 : 7);
    const HZ = H / 2;

    let gr = g.createLinearGradient(0, 0, 0, HZ);
    gr.addColorStop(0, p.sky[0]); gr.addColorStop(.62, p.sky[1]); gr.addColorStop(1, p.sky[2]);
    // Sky runs a little past the horizon: where a ridge dips below it, the
    // strip above the ground would otherwise stay transparent, which WebGL
    // draws as a black band.
    g.fillStyle = gr; g.fillRect(0, 0, W, HZ + 14);

    for (let i = 0; i < p.stars; i++) {
      g.fillStyle = `rgba(255,255,255,${.3 + rnd() * .6})`;
      g.fillRect(rnd() * W, rnd() * HZ * .55, 1.6, 1.6);
    }

    const sx = W * .62, sy = HZ - 150;
    wrapDraw(sx, 260, x => {
      const glow = g.createRadialGradient(x, sy, 10, x, sy, 260);
      glow.addColorStop(0, p.sunGlow + '.75)'); glow.addColorStop(1, p.sunGlow + '0)');
      g.fillStyle = glow; g.fillRect(x - 260, sy - 260, 520, 520);
      g.fillStyle = p.sun; g.beginPath(); g.arc(x, sy, 30, 0, 7); g.fill();
    });

    for (let i = 0; i < 26; i++) {
      const x = rnd() * W, y = 120 + rnd() * 300, w = 60 + rnd() * 160, a = .08 + rnd() * .18;
      wrapDraw(x, w, cx => {
        g.fillStyle = p.cloud + a + ')';
        for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(cx + (k - 1.5) * w * .35, y + (k % 2) * 6, w * .45, 14 + rnd() * 10, 0, 0, 7); g.fill(); }
      });
    }

    // Ridges are sums of sines whose periods divide the width exactly, so
    // they meet themselves at the seam.
    const P = 2 * Math.PI / W;
    const ridge = (base, amp, f, ph, color) => {
      g.fillStyle = color; g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W; x += 4) {
        const y = base - amp * (Math.sin(x * P * f[0] + ph) + .55 * Math.sin(x * P * f[1] + ph * 2) + .25 * Math.sin(x * P * f[2] + ph * 3));
        g.lineTo(x, y);
      }
      g.lineTo(W, H); g.closePath(); g.fill();
    };
    ridge(HZ - 6, 34, [3, 7, 13], 1.3, p.far);
    ridge(HZ + 4, 24, [5, 9, 17], 2.2, p.near);

    gr = g.createLinearGradient(0, HZ, 0, H);
    gr.addColorStop(0, p.ground[0]); gr.addColorStop(.35, p.ground[1]); gr.addColorStop(1, p.ground[2]);
    g.fillStyle = gr; g.fillRect(0, HZ + 10, W, H - HZ);
    ridge(HZ + 18, 10, [8, 15, 23], .4, p.hills);

    const lx = W * .3;
    wrapDraw(lx, 230, x => {
      g.fillStyle = p.water; g.beginPath(); g.ellipse(x, HZ + 62, 230, 34, 0, 0, 7); g.fill();
      g.fillStyle = p.waterHi; g.fillRect(x - 150, HZ + 58, 300, 2); g.fillRect(x - 90, HZ + 70, 180, 2);
    });

    for (let i = 0; i < 6; i++) {
      const x = W * .84 + i * 34, h = 30 + (i % 3) * 12, y = HZ + 34;
      g.fillStyle = p.wall; g.fillRect(x, y - h, 26, h);
      g.fillStyle = p.roof; g.beginPath(); g.moveTo(x - 4, y - h); g.lineTo(x + 13, y - h - 14); g.lineTo(x + 30, y - h); g.fill();
      if (p.lights) { g.fillStyle = '#ffd27a'; g.fillRect(x + 6, y - h + 8, 5, 5); g.fillRect(x + 15, y - h + 18, 5, 5); }
    }

    for (let i = 0; i < 140; i++) {
      const x = rnd() * W, y = HZ + 30 + Math.pow(rnd(), 1.6) * 260, h = 10 + (y - HZ) * .18;
      if (Math.abs(x - lx) < 240 && y < HZ + 100) continue;
      wrapDraw(x, h, cx => {
        g.fillStyle = p.tree; g.beginPath(); g.moveTo(cx, y - h); g.lineTo(cx - h * .32, y); g.lineTo(cx + h * .32, y); g.fill();
      });
    }

    g.font = '600 26px -apple-system, Segoe UI, Roboto, sans-serif';
    g.textAlign = 'center'; g.fillStyle = p.label;
    [['N', .5], ['E', .75], ['S', 0], ['S', 1], ['W', .25]].forEach(([t, u]) => g.fillText(t, u * W, HZ + 150));
    return c;
  }

  // Shrinks or stretches an uploaded photo to 2:1 within the GPU's texture
  // limit. TV boxes have the same kind of limit, which is why the real
  // pipeline will do this at upload time too.
  function fromImage(img, maxTex) {
    const w = Math.min(maxTex || 4096, 4096), h = w / 2;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return c;
  }

  // ---- WebGL ----
  const glc = document.createElement('canvas');
  const gl = glc.getContext('webgl', { preserveDrawingBuffer: true, antialias: false, premultipliedAlpha: false });
  const textures = new Map();
  let prog, loc = {};
  const maxTex = gl ? gl.getParameter(gl.MAX_TEXTURE_SIZE) : 2048;

  if (gl) {
    const vs = `attribute vec2 p; varying vec2 v; void main(){ v = p; gl_Position = vec4(p, 0., 1.); }`;
    const fs = `precision highp float;
      uniform sampler2D tex; uniform float yaw, pitch, t, aspect; varying vec2 v;
      const float PI = 3.14159265;
      void main(){
        vec3 d = normalize(vec3(v.x * t, v.y * t / aspect, -1.));
        float cp = cos(pitch), sp = sin(pitch);
        d = vec3(d.x, d.y * cp - d.z * sp, d.y * sp + d.z * cp);
        float cy = cos(yaw), sy = sin(yaw);
        d = vec3(d.x * cy - d.z * sy, d.y, d.x * sy + d.z * cy);
        float lon = atan(d.x, -d.z);
        float lat = asin(clamp(d.y, -1., 1.));
        gl_FragColor = texture2D(tex, vec2(fract(lon / (2. * PI) + .5), .5 - lat / PI));
      }`;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const pl = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(pl);
    gl.vertexAttribPointer(pl, 2, gl.FLOAT, false, 0, 0);
    ['tex', 'yaw', 'pitch', 't', 'aspect'].forEach(n => loc[n] = gl.getUniformLocation(prog, n));
  }

  function texture(key) {
    if (textures.has(key)) return textures.get(key);
    const src = source(key);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    // LINEAR without mipmaps: mipmapping plus the fract() wrap draws a seam.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    textures.set(key, t);
    return t;
  }

  function source(key) {
    if (!sources.has(key)) sources.set(key, generate(key));
    return sources.get(key);
  }

  function add(key, img) { sources.set(key, fromImage(img, maxTex)); }

  const rad = d => d * Math.PI / 180;

  // Renders the view into a 2D canvas whose backing size is already set.
  function render(target, key, yaw, pitch, hfov) {
    const w = target.width, h = target.height;
    if (!w || !h) return;
    const ctx = target.getContext('2d');
    if (!gl) return fallback(ctx, key, yaw, pitch, hfov, w, h);
    if (glc.width < w) glc.width = w;
    if (glc.height < h) glc.height = h;
    gl.viewport(0, 0, w, h);
    gl.bindTexture(gl.TEXTURE_2D, texture(key));
    gl.uniform1i(loc.tex, 0);
    gl.uniform1f(loc.yaw, rad(yaw));
    gl.uniform1f(loc.pitch, rad(pitch));
    gl.uniform1f(loc.t, Math.tan(rad(hfov) / 2));
    gl.uniform1f(loc.aspect, w / h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // GL's origin is bottom-left, so our w×h view sits at the bottom of the
    // (possibly larger) shared canvas.
    ctx.drawImage(glc, 0, glc.height - h, w, h, 0, 0, w, h);
  }

  // Flat slice of the panorama, for browsers without WebGL. Looks
  // stretched at the edges but keeps the prototype usable.
  function fallback(ctx, key, yaw, pitch, hfov, w, h) {
    const src = source(key), SW = src.width, SH = src.height;
    const sw = SW * hfov / 360, sh = Math.min(SH, sw * h / w);
    const sy = Math.max(0, Math.min(SH - sh, SH / 2 - pitch / 180 * SH - sh / 2));
    let sx = ((yaw / 360 + .5) * SW - sw / 2) % SW; if (sx < 0) sx += SW;
    const first = Math.min(sw, SW - sx);
    ctx.drawImage(src, sx, sy, first, sh, 0, 0, w * first / sw, h);
    if (first < sw) ctx.drawImage(src, 0, sy, sw - first, sh, w * first / sw, 0, w * (sw - first) / sw, h);
  }

  function thumb(key, yaw = 15, w = 320, h = 180) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    render(c, key, yaw, 4, 100);
    return c.toDataURL('image/jpeg', .85);
  }

  return { render, thumb, add, maxTex };
})();
