export function paper(w, h) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  return el;
}
export const themes = [
  {
    bg: '#102333',
    front: '#17475b',
    mid: '#388a8b',
    sky: '#ed9659',
    sun: '#ffdc92',
    ink: '#fff1bf',
    accent: '#e7683c',
  },
  {
    bg: '#12233b',
    front: '#23476c',
    mid: '#3979aa',
    sky: '#73c4c4',
    sun: '#f1e3b5',
    ink: '#e8ffff',
    accent: '#7ad4bb',
  },
  {
    bg: '#280f2d',
    front: '#602353',
    mid: '#be4963',
    sky: '#ff9364',
    sun: '#ffdf95',
    ink: '#fff4ce',
    accent: '#dc6575',
  },
];
export function poster(el, state, image) {
  const { theme = 0, base = 'demo', strokes = [] } = state;
  const g = el.getContext('2d'),
    t = themes[theme],
    w = 900,
    h = 600;
  g.save();
  g.scale(el.width / w, el.height / h);
  const rect = (c, x, y, ww, hh) => {
    g.fillStyle = c;
    g.fillRect(x, y, ww, hh);
  };
  const disc = (c, x, y, r) => {
    g.fillStyle = c;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  const fill = (c, d) => {
    g.fillStyle = c;
    g.fill(new Path2D(d));
  };
  const pen = (c, size, d) => {
    g.lineWidth = size;
    g.strokeStyle = c;
    g.stroke(new Path2D(d));
  };
  rect(t.bg, 0, 0, w, h);
  if (base === 'demo') {
    const sky = g.createLinearGradient(0, 0, 0, 450);
    sky.addColorStop(0, t.bg);
    sky.addColorStop(0.47, t.mid);
    sky.addColorStop(0.86, t.sky);
    rect(sky, 0, 0, w, h);
    for (let i = 0; i < 75; i++)
      disc(t.ink, ((i * 94.652 + 116) % 875) + 10, ((i * 56.1) % 195) + 10, 0.4 + (i % 4) * 0.53);
    for (let i = 0; i < 6; i++) {
      const x = 87 + ((i * 351) % 705),
        y = 82 + 84 * Math.sin(i * 123.345),
        r = 4 + (i % 3) * 3;
      g.save();
      g.translate(x, y);
      g.scale(r, r);
      fill(t.ink, 'M0 -1 L.21 -.21 1 0 .21 .21 0 1 -.21 .21 -1 0 -.21 -.21 Z');
      g.restore();
    }
    disc(t.sun, 450, 272, 152);
    fill(t.mid, 'M0 244L146 185 298 332 360 311 397 319 477 357 612 266 650 275 765 182 900 301V610H0Z');
    fill(t.front, 'M0 198L103 226 171 276 215 285 300 373 466 399 600 354 689 324 795 278 900 197V600H0Z');
    fill(t.bg, 'M0 240L65 298 99 300 177 368 242 388 315 394 457 456 684 369 760 353 892 273 900 282V600H0Z');
    fill(t.mid, 'M0 424 Q240 392 461 421 Q720 390 900 416V600H0Z');
    fill(t.front, 'M0 463 Q280 422 461 456 Q770 418 900 464V600H0Z');
    for (let i = 0; i < 34; i++) {
      const x = ((i * 172.91) % 870) + 7,
        y = 431 + ((i * 31.6) % 150);
      rect(i % 3 === 0 ? t.mid : t.bg, x, y, ((i * 26.973) % 60) + 9, (i % 3) + 1);
      if (i % 2) rect(t.sun, 440 + 65 * Math.cos(4.3 * i), 418 + i * 4.7, 7 + ((i * 9.51) % 56), 3);
    }
    fill(t.bg, 'M283 427 Q379 439 524 424 L495 444 329 446Z');
    fill(t.ink, 'M384 272 Q349 341 319 415 L386 412Z');
    fill(t.accent, 'M393 249 L485 409 395 412Z');
    pen(t.bg, 5, 'M392 235V433');
    fill(t.bg, 'M392 235l-47 13 47 9Z');
    for (const [x, y, k] of [
      [521, 218, 1],
      [611, 176, 0.68],
      [566, 154, 0.52],
    ]) {
      g.save();
      g.translate(x, y);
      g.scale(k, k);
      pen(t.bg, 7, 'M-45 -18 Q-12 -15 0 4 Q15 -18 44 -15');
      g.restore();
    }
    const a = () => {
      let b = 42;
      return () => ((b = Math.imul(b, 1664525) + 1013904223) >>> 0) / 4294967296;
    };
    const rng = a();
    for (let i = 0; i < 5300; i++)
      rect(i % 2 ? '#ffedbd20' : '#05081d18', rng() * 900, rng() * 600, rng() * 2.5 + 1, 1.8);
    pen(t.ink, 4, 'M20 20H880V580H20Z');
  } else if (base === 'image' && image) {
    const ratio = Math.min(900 / image.width, 600 / image.height);
    g.drawImage(
      image,
      (900 - image.width * ratio) / 2,
      (600 - image.height * ratio) / 2,
      image.width * ratio,
      image.height * ratio,
    );
  }
  for (const s of strokes) {
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.strokeStyle = s.color;
    let last = s.points[0];
    for (const p of s.points) {
      g.beginPath();
      g.moveTo(last[0], last[1]);
      g.lineTo(p[0] + 0.01, p[1] + 0.01);
      g.lineWidth = s.size * (p[2] || 1);
      g.stroke();
      last = p;
    }
  }
  g.restore();
}
export function labelCanvas(text, fg, bg, w = 1350, h = 230, weight = 700) {
  const el = paper(w, h),
    c = el.getContext('2d');
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  let size = h * 0.7;
  c.font = weight + ' ' + size + 'px system-ui, sans-serif';
  size *= Math.min(1, (w * 0.94) / c.measureText(text).width);
  c.font = weight + ' ' + size + 'px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = fg;
  c.fillText(text, w / 2, h * 0.526);
  return el;
}
