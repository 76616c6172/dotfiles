/* v28: a separate, nondestructive branch of Rubin Presence.
 * One textured relief mesh, a procedural reveal, and bounded constellation dust.
 * The single reference image supplies texture, NOT a reconstructed 3D face.
 * Reuses v26's origin-clean atlas without changing its assets or renderer.
 */
const RubinPresence = (() => {
  const CYCLE = 112;
  const TAU = Math.PI * 2;
  const ASPECT = RUBIN_PORTRAIT_DATA.width / RUBIN_PORTRAIT_DATA.height;
  const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * x * (x * (x * 6 - 15) + 10); };
  const phase = seconds => ((seconds % CYCLE) + CYCLE) % CYCLE;
  const DEFAULTS = Object.freeze({ strength: .42, motion: .50 });
  let pinned = false, strength = DEFAULTS.strength, motion = DEFAULTS.motion, loaded = false;
  let atlas, renderer = null;

  // Quintic eases settle completely between gestures: no perpetual oscillation.
  const ease = (t, start, end) => smooth((t - start) / (end - start));
  const pulse = (t, start, peak, end) => ease(t, start, peak) * (1 - ease(t, peak, end));

  function state(seconds) {
    const t = phase(seconds);
    const approval = pulse(t, 40, 45, 52);
    return pinned ? { t, gather: 1, depart: 0, opacity: 1, omen: 0, approval } : {
      t,
      gather: ease(t, 12, 36),
      depart: ease(t, 58, 83),
      opacity: ease(t, 3, 15) * (1 - ease(t, 72, 85)),
      omen: pulse(t, 4, 17, 35),
      approval,
    };
  }

  function pose(seconds) {
    const t = phase(seconds);
    const turnIn = ease(t, 10, 32);
    const turnOut = ease(t, 56, 78);
    const reset = ease(t, 90, 108); // Reset only after the apparition is gone.
    const attention = turnIn * (1 - turnOut);
    const recognition = pulse(t, 32, 37, 42);
    const approval = pulse(t, 40, 45, 52); // One slow nod, not a bobbing loop.
    return {
      yaw: motion * (-.22 + .26 * turnIn - .28 * turnOut + .02 * reset),
      pitch: motion * (.018 * (1 - attention) + .015 * recognition - .085 * approval),
      roll: motion * (-.025 + .031 * attention - .009 * recognition + .006 * approval),
      dx: motion * (-.009 + .014 * attention),
      dy: motion * (.002 * (1 - attention) + .004 * approval),
      breath: 1 + motion * (.008 * attention + .004 * recognition - .003 * approval),
    };
  }

  // Hand-shaped shallow relief, not an inferred face model. Hair/cheeks/nose
  // sit at different depths so a small turn is more than a flat card rotation.
  function relief(u, v) {
    const head = Math.exp(-(((u - .565) / .225) ** 2 + ((v - .29) / .32) ** 2) * 1.6);
    const nose = Math.exp(-(((u - .615) / .062) ** 2 + ((v - .315) / .08) ** 2) * 1.7);
    const body = Math.exp(-(((u - .50) / .46) ** 2 + ((v - .70) / .38) ** 2) * 1.5);
    return [.20 * head + .085 * nose + .10 * body, 1 - smooth((v - .40) / .24)];
  }

  // Must match VERTEX below. Used by dust so it attaches to the moving face.
  function project(u, v, depth, head, p, size, cx, cy) {
    const yaw = p.yaw * (.22 + .78 * head);
    const x = (u - .55) * ASPECT, y = v - .56;
    const rx = x * Math.cos(yaw) + depth * Math.sin(yaw);
    const z = -x * Math.sin(yaw) + depth * Math.cos(yaw);
    const ry = y * Math.cos(p.pitch) - z * Math.sin(p.pitch) * head;
    const perspective = 2.8 / (2.8 - z * .6);
    const cr = Math.cos(p.roll), sr = Math.sin(p.roll);
    return [cx + (rx * cr - ry * sr) * perspective * size,
      cy + (rx * sr + ry * cr) * perspective * size];
  }

  const dust = [];
  for (let i = 0; i < 720; i++) {
    const source = RUBIN_PORTRAIT_DATA.stars[i % RUBIN_PORTRAIT_DATA.stars.length];
    const seed = (Math.sin(i * 127.1 + 28) * 43758.5453) % 1;
    const f = Math.abs(seed);
    const u = source[0] + (i < 240 ? 0 : (f - .5) * .012);
    const v = source[1] + (i < 240 ? 0 : (Math.sin(i * 3.7) * .006));
    // Avoid glints that read as pupils or sparkling open eyes. Texture carries
    // the serene expression; this attenuation follows the same moving surface.
    const eyeQuiet = 1 - .95 * RubinEyeDetail.weights(u, v).surround;
    dust.push({ u, v, light: source[2] * eyeQuiet, seed: f, angle: source[3] + i * 2.4, relief: relief(u, v) });
  }

  const VERTEX = `
    precision highp float;
    attribute vec4 aPoint;
    uniform vec2 uViewport;
    uniform vec2 uCenter;
    uniform float uScale;
    uniform vec3 uPose;
    varying vec2 vUV;
    void main() {
      vUV = aPoint.xy;
      float yaw = uPose.x * (.22 + .78 * aPoint.w);
      float x = (aPoint.x - .55) * ${ASPECT.toFixed(8)};
      float y = aPoint.y - .56;
      float rx = x * cos(yaw) + aPoint.z * sin(yaw);
      float z = -x * sin(yaw) + aPoint.z * cos(yaw);
      float ry = y * cos(uPose.y) - z * sin(uPose.y) * aPoint.w;
      float perspective = 2.8 / (2.8 - z * .6);
      vec2 p = vec2(rx * cos(uPose.z) - ry * sin(uPose.z),
                    rx * sin(uPose.z) + ry * cos(uPose.z));
      p = (uCenter + p * perspective * uScale) / uViewport;
      gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.);
    }
  `;
  const FRAGMENT = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform sampler2D uImage;
    uniform vec3 uReveal;
    uniform vec2 uRitual;
    uniform float uStrength;
    uniform float uTime;
    varying vec2 vUV;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                 mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
    }
    void main() {
      float ink = texture2D(uImage, vUV).a;
      // Slowly folding veils: domain-warped, spatially coherent, never flashing.
      vec2 drift = vec2(sin(uTime), cos(uTime)) * .34;
      vec2 warp = vec2(noise(vUV * 4. + drift), noise(vUV * 4. - drift + 7.));
      vec2 cloudUV = vUV * vec2(8.,10.) + warp * 1.9;
      float cloud = .70 * noise(cloudUV) + .30 * noise(cloudUV * 2.3);
      float detail = noise(vUV * vec2(63.,79.) + warp);
      float sanctuary = 1. - smoothstep(.10, .62, length((vUV - vec2(.565,.31)) * vec2(1.1,.85)));
      // The face is sensed first; the shoulders follow. No top-to-bottom wipe.
      float field = .26 + .55 * cloud + .09 * detail - .13 * sanctuary;
      float front = min(uReveal.x * 1.25,
                        1.25 - uReveal.y * 1.55 + (1. - vUV.y) * .16);
      float reveal = smoothstep(field - .15, field + .15, front);
      float edge = exp(-abs(front - field) * 21.);
      // Before materialization, only scattered glyphs catch moving silken light.
      float silk = exp(-abs(sin(vUV.y * 14. + warp.x * 5. + uTime * 2.)) * 13.);
      float glimpses = uRitual.x * (.035 + .24 * silk) * smoothstep(.36,.75,cloud) * (.35 + .65 * sanctuary);
      float shimmer = .96 + .04 * sin(uTime * 3. + vUV.y * 9. + vUV.x * 6.);
      float light = max(reveal * (1. + edge * .48), glimpses);
      float alpha = ink * light * uReveal.z * uStrength * shimmer * (1. + uRitual.y * .035);
      vec3 color = mix(vec3(.86,.87,.90), vec3(1.,.92,.76), clamp(reveal * .8 + edge * .25, 0., 1.));
      // Premultiplied output for the transparent offscreen WebGL canvas.
      gl_FragColor = vec4(color * alpha, alpha);
    }
  `;

  function makeRenderer() {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    if (!gl) return null;
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const vertices = [];
    const grid = 40;
    function vertex(x, y) { const u = x / grid, v = y / grid; vertices.push(u, v, ...relief(u, v)); }
    for (let y = 0; y < grid; y++) for (let x = 0; x < grid; x++) {
      vertex(x,y); vertex(x+1,y); vertex(x,y+1);
      vertex(x,y+1); vertex(x+1,y); vertex(x+1,y+1);
    }
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    const point = gl.getAttribLocation(program, 'aPoint');
    gl.enableVertexAttribArray(point); gl.vertexAttribPointer(point, 4, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    const uniforms = Object.fromEntries(['Viewport','Center','Scale','Pose','Reveal','Ritual','Strength','Time']
      .map(name => [name, gl.getUniformLocation(program, `u${name}`)]));
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault(); renderer = null; // Continue with the 2D fallback.
    });
    return { canvas, render(width, height, size, cx, cy, p, s) {
      // Bound the extra render target; no DPR-squared offscreen memory growth.
      const scale = Math.min(1, 1600 / width, 1100 / height);
      const rw = Math.max(1, Math.round(width * scale)), rh = Math.max(1, Math.round(height * scale));
      if (canvas.width !== rw || canvas.height !== rh) { canvas.width = rw; canvas.height = rh; }
      gl.viewport(0, 0, rw, rh); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uniforms.Viewport, width, height);
      gl.uniform2f(uniforms.Center, cx, cy);
      gl.uniform1f(uniforms.Scale, size);
      gl.uniform3f(uniforms.Pose, p.yaw, p.pitch, p.roll);
      gl.uniform3f(uniforms.Reveal, s.gather, s.depart, s.opacity);
      gl.uniform2f(uniforms.Ritual, s.omen, s.approval);
      gl.uniform1f(uniforms.Strength, strength);
      gl.uniform1f(uniforms.Time, s.t / CYCLE * TAU);
      gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 4);
    } };
  }

  const ready = Promise.all(RUBIN_PORTRAIT_DATA.layers.map(async src => {
    const image = new Image(); image.src = src; await image.decode(); return image;
  })).then(images => {
    atlas = document.createElement('canvas');
    atlas.width = RUBIN_PORTRAIT_DATA.width; atlas.height = RUBIN_PORTRAIT_DATA.height;
    const context = atlas.getContext('2d');
    for (const image of images) context.drawImage(image, 0, 0);
    // One-time, localized source-glyph enhancement. Baked into the texture so
    // lashes share the exact relief, nod, reveal and dissolution in both backends.
    RubinEyeDetail.apply(context);
    try { renderer = makeRenderer(); }
    catch (error) { console.warn('[ascension] Using 2D fallback:', error.message); }
    loaded = true;
  });

  function drawAura(ctx, size, cx, cy, s, angle) {
    const power = strength * s.opacity * (.38 + .62 * s.omen + .12 * s.approval);
    const y = cy - size * .25;
    const radius = size * (.44 + .07 * (1 - s.gather) + .08 * s.depart);
    const glow = ctx.createRadialGradient(cx, y, radius * .35, cx, y, radius);
    glow.addColorStop(0, 'rgba(202,181,137,0)');
    glow.addColorStop(.60, `rgba(202,181,137,${power * .025})`);
    glow.addColorStop(.82, `rgba(156,168,183,${power * .035})`);
    glow.addColorStop(1, 'rgba(156,168,183,0)');
    ctx.fillStyle = glow; ctx.fillRect(cx-radius, y-radius, radius*2, radius*2);
    // Long, barely visible silk threads foretell the face without outlining it.
    for (let i = 0; i < 3; i++) {
      const side = i === 1 ? -1 : 1;
      const offset = size * (.16 + i * .075);
      const curl = Math.sin(angle + i * 1.7) * size * .05;
      ctx.beginPath();
      ctx.moveTo(cx + side * offset * 1.8, y + size * .49);
      ctx.bezierCurveTo(cx - side * offset + curl, y + size * .22,
        cx + side * offset * 1.4, y - size * .09,
        cx + side * offset * .4, y - size * .40);
      ctx.strokeStyle = `rgba(175,188,212,${power * .032})`;
      ctx.lineWidth = 5 + i * 2; ctx.stroke();
      ctx.strokeStyle = `rgba(224,218,203,${power * .055})`;
      ctx.lineWidth = .65; ctx.stroke();
    }
    // Broken, slowly opening orbital threads: no hard ring or rotating emblem.
    for (let i = 0; i < 5; i++) {
      const r = radius * (.78 + i * .08);
      const start = -.9 + i * 1.24 + Math.sin(angle) * .15;
      ctx.beginPath();
      ctx.ellipse(cx, y, r, r * (.78 + i * .025), -.25, start, start + .48 + .18 * s.gather);
      ctx.strokeStyle = `rgba(227,211,180,${power * .095})`;
      ctx.lineWidth = .6; ctx.stroke();
    }
  }

  function drawDust(ctx, size, cx, cy, p, s) {
    const angle = s.t / CYCLE * TAU;
    const flight = (1 - s.gather) * .85 + s.depart;
    ctx.fillStyle = '#ece2cb';
    for (let i = 0; i < dust.length; i++) {
      const d = dust[i];
      const [tx, ty] = project(d.u, d.v, ...d.relief, p, size, cx, cy);
      const swirl = d.angle + (1 - s.gather) * 1.3 + s.depart * 1.7;
      const spread = size * (.075 + d.seed * .24) * flight;
      const x = tx + Math.cos(swirl) * spread;
      const y = ty + Math.sin(swirl) * spread * .65 - s.depart * size * (.09 + d.seed * .25);
      const twinkle = .55 + .45 * Math.sin(angle * 4 + d.angle);
      // Stars awaken in small groups, rather than announcing the entire outline.
      const awaken = pinned ? 1 : ease(s.t, 4 + d.seed * 9, 12 + d.seed * 11);
      const alpha = strength * s.opacity * awaken * d.light * (.18 + 1.65 * flight) * (.5 + .5 * twinkle);
      ctx.globalAlpha = alpha;
      const radius = .65 + d.seed * .70;
      ctx.fillRect(x-radius/2, y-radius/2, radius, radius);
      if (i % 7 === 0) {
        ctx.globalAlpha = alpha * .22;
        ctx.fillRect(x-2.5, y-.25, 5, .5); ctx.fillRect(x-.25, y-3.5, .5, 7);
      }
      if (flight > .08 && i % 3 === 0) {
        const dx = x - tx, dy = y - ty;
        const length = Math.max(1, Math.hypot(dx,dy));
        const trail = Math.min(9, length * .055);
        ctx.globalAlpha = alpha * .18;
        ctx.strokeStyle = '#e9d5ae'; ctx.lineWidth = .55;
        ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x-dx/length*trail,y-dy/length*trail); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function draw(ctx, width, height, seconds) {
    if (!loaded || strength === 0) return;
    const s = state(seconds);
    if (s.opacity < .001) return;
    const p = pose(seconds);
    const size = Math.min(height * 1.10, width * 1.05 / ASPECT) * p.breath;
    const cx = width * (.52 + p.dx), cy = height * (.56 + p.dy);
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    drawAura(ctx, size, cx, cy, s, s.t / CYCLE * TAU);
    if (renderer) {
      renderer.render(width, height, size, cx, cy, p, s);
      ctx.drawImage(renderer.canvas, 0, 0, width, height);
    } else {
      // Lower-cost, graceful fallback: affine sway + the same dust choreography.
      ctx.save(); ctx.translate(cx + Math.sin(p.yaw) * size * .12, cy - Math.sin(p.pitch) * size * .15);
      ctx.rotate(p.roll); ctx.scale(Math.cos(p.yaw), 1);
      ctx.globalAlpha = strength * s.opacity * Math.max(s.gather * (1-s.depart), s.omen * .035);
      ctx.drawImage(atlas, -size*ASPECT*.55, -size*.56, size*ASPECT, size);
      ctx.restore();
    }
    drawDust(ctx, size, cx, cy, p, s);
    ctx.restore();
  }

  return {
    ready, draw, state, pose, cycle: CYCLE, defaults: DEFAULTS,
    get backend() { return renderer ? 'relief mesh' : '2D fallback'; },
    get pinned() { return pinned; },
    set pinned(value) { pinned = Boolean(value); },
    set strength(value) { if (Number.isFinite(value)) strength = Math.max(0, Math.min(.65, value)); },
    set motion(value) { if (Number.isFinite(value)) motion = Math.max(0, Math.min(1.6, value)); },
  };
})();
