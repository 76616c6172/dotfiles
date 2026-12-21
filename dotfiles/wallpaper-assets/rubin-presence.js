/* v26 portrait pass. Cached ASCII textures + a small constellation of anchors.
 * Composited BEFORE foreground stars and the existing v23 refraction pass.
 * No network requests, pixel readbacks, or glyph rasterization in the frame loop.
 */
const RubinPresence = (() => {
  const TUNING = {
    cycle: 96,
    arrival: 3,
    fadeIn: 17,
    hold: 9,
    fadeOut: 23,
    stagger: 1.8,
    strength: 0.30,
    height: 1.10,
    centerX: 0.51,
    centerY: 0.51,
  };
  const images = RUBIN_PORTRAIT_DATA.layers.map(src => {
    const image = new Image();
    image.src = src;
    return image;
  });
  let loaded = false;
  let pinned = false;
  let strength = TUNING.strength;
  const ready = Promise.all(images.map(image => image.decode())).then(() => { loaded = true; });

  function smooth(t) {
    t = Math.max(0, Math.min(1, t));
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function envelope(seconds, layer = 0) {
    const phase = ((seconds % TUNING.cycle) + TUNING.cycle) % TUNING.cycle;
    const age = phase - TUNING.arrival - layer * TUNING.stagger;
    if (age < 0) return 0;
    if (age < TUNING.fadeIn) return smooth(age / TUNING.fadeIn);
    const departure = age - TUNING.fadeIn - TUNING.hold;
    if (departure < 0) return 1;
    return 1 - smooth(departure / TUNING.fadeOut);
  }

  function draw(ctx, width, height, seconds) {
    if (!loaded || strength === 0) return;
    const levels = images.map((_, i) => pinned ? 1 : envelope(seconds, i));
    if (Math.max(...levels) < .001) return;
    // Vast, slightly elevated figure. Width constraint also fits portrait screens.
    const ph = Math.min(height * TUNING.height, width * 1.05 * RUBIN_PORTRAIT_DATA.height / RUBIN_PORTRAIT_DATA.width);
    const pw = ph * RUBIN_PORTRAIT_DATA.width / RUBIN_PORTRAIT_DATA.height;
    const angle = seconds * Math.PI * 2 / TUNING.cycle;
    const x = width * TUNING.centerX - pw / 2 + Math.sin(angle) * width * .004;
    const y = height * TUNING.centerY - ph / 2 + Math.cos(angle) * height * .004;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < images.length; i++) {
      // Out-of-phase groups breathe, but never flicker like terminal noise.
      ctx.globalAlpha = strength * levels[i] * (.89 + .11 * Math.sin(angle * 3 + i * 1.7));
      ctx.drawImage(images[i], x, y, pw, ph);
    }
    ctx.fillStyle = '#f2e6ce';
    for (let i = 0; i < RUBIN_PORTRAIT_DATA.stars.length; i++) {
      const [sx, sy, light, phase] = RUBIN_PORTRAIT_DATA.stars[i];
      const level = levels[i % levels.length];
      const shimmer = .50 + .50 * Math.sin(angle * 5 + phase);
      ctx.globalAlpha = strength * level * light * (.35 + shimmer * .65);
      const px = x + sx * pw + Math.sin(angle + phase) * .6;
      const py = y + sy * ph + Math.cos(angle + phase) * .6;
      const radius = .28 + light * .42;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
      if (i % 19 === 0) {
        ctx.globalAlpha *= .32;
        ctx.fillRect(px - 2.4, py - .25, 4.8, .5);
        ctx.fillRect(px - .25, py - 3.2, .5, 6.4);
      }
    }
    ctx.restore();
  }

  return {
    ready,
    draw,
    envelope,
    get pinned() { return pinned; },
    set pinned(value) { pinned = Boolean(value); },
    set strength(value) {
      if (Number.isFinite(value)) strength = Math.max(0, Math.min(.65, value));
    },
  };
})();
