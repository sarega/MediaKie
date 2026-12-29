import type { ProductionAsset } from '../../models/assets';
import {
  DESIGN_WIDTH as W, DESIGN_HEIGHT as H, type DesignVersion, type DesignStroke, type DesignMoon,
} from '../../models/workshopDesign';

// Never download a remote generation just to open a draft. The user can bring
// that file into the project Library before using its pixels in the sketch.
export function localImage(a: ProductionAsset) {
  return a.kind === 'image' && /^\/(?:library|projects\/[^/]+\/library|shared-library)\/[^/?#]+(?:\?[^#]*)?$/.test(a.url);
}
function surface(width = W, height = H) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

export async function loadDesignImage(asset?: ProductionAsset) {
  if (!asset || !localImage(asset)) throw Error('This image needs a local copy in the Library.');
  const image = new Image();
  image.src = asset.url;
  await image.decode();
  const scale = Math.min(1, W / image.naturalWidth, H / image.naturalHeight);
  const reduced = surface(Math.max(1, Math.round(image.naturalWidth * scale)), Math.max(1, Math.round(image.naturalHeight * scale)));
  reduced.getContext('2d').drawImage(image, 0, 0, reduced.width, reduced.height);
  return reduced;
}

function place(ctx: CanvasRenderingContext2D, image: HTMLCanvasElement, x: number, y: number, width: number, height: number) {
  const scale = Math.min(width / image.width, height / image.height);
  const w = image.width * scale, h = image.height * scale;
  ctx.drawImage(image, x + (width-w)/2, y + (height-h)/2, w, h);
}

// CPU edge pass also works on WebKit where canvas.filter support varies.
function pencil(ctx: CanvasRenderingContext2D) {
  const frame = ctx.getImageData(0, 0, W, H);
  const pixels = frame.data;
  const gray = new Uint8ClampedArray(W * H);
  for (let i = 0; i < gray.length; i++) {
    const p = i * 4;
    gray[i] = pixels[p] * .26 + pixels[p+1] * .65 + pixels[p+2] * .09;
  }
  for (let i = 0; i < gray.length; i++) {
    const p = i * 4;
    const dx = i % W < W - 2 ? gray[i+2] - gray[i] : 0;
    const dy = i < gray.length - 2 * W ? gray[i+2*W] - gray[i] : 0;
    const ink = Math.min(208, (255-gray[i])*.29 + (Math.abs(dx)+Math.abs(dy))*1.65);
    pixels[p] = 252 - ink;
    pixels[p+1] = 249 - ink * .97;
    pixels[p+2] = 241 - ink * .89;
  }
  ctx.putImageData(frame, 0, 0);
}

export type ImageLoader = (assetId: string) => Promise<HTMLCanvasElement>;
export async function paintDesignBase(v: DesignVersion, load: ImageLoader) {
  const canvas = surface(), g = canvas.getContext('2d');
  g.fillStyle = '#f7f4ed';
  g.fillRect(0, 0, W, H);
  const enabled = v.sources.filter(s => s.enabled);
  const pictures = enabled.filter(s => s.role === 'picture');
  const frames = await Promise.all(pictures.map(s => load(s.assetId)));
  if (frames.length === 1 || (frames.length && v.layout === 'single')) {
    place(g, frames[0], 0, 0, W, H);
  } else if (frames.length && v.layout === 'inset') {
    const count = frames.length - 1, cols = count > 5 ? 2 : 1;
    const rows = Math.ceil(count / cols), side = cols === 1 ? 330 : 450;
    place(g, frames[0], 0, 0, W - side - 8, H);
    frames.slice(1).forEach((image, i) => place(g, image, W - side + (i%cols)*side/cols,
      Math.floor(i/cols)*H/rows, side/cols - 6, H/rows - 6));
  } else if (frames.length) {
    const cols = frames.length <= 4 ? 2 : frames.length <= 9 ? 3 : 4;
    const rows = Math.ceil(frames.length/cols);
    frames.forEach((image, i) => place(g, image, (i%cols)*W/cols + 4,
      Math.floor(i/cols)*H/rows + 4, W/cols - 8, H/rows - 8));
  }
  const palette = enabled.filter(s => s.role === 'palette');
  if (palette.length) {
    const swatch = surface(1,1).getContext('2d');
    const colors = await Promise.all(palette.map(s => load(s.assetId)));
    for (const image of colors) {
      swatch.clearRect(0,0,1,1);
      swatch.drawImage(image,0,0,1,1);
      const [r, green, b] = swatch.getImageData(0,0,1,1).data;
      g.fillStyle = 'rgba(' + [r,green,b,0.3 / colors.length].join(',') + ')';
      g.fillRect(0,0,W,H);
    }
  }
  if (v.look === 'pencil') pencil(g);
  else if (v.look !== 'natural') {
    const warm = v.look === 'warm';
    const gradient = g.createLinearGradient(warm ? 0 : W, 0, warm ? W : 0, H);
    gradient.addColorStop(0, warm ? '#ffa43775' : '#83d6ff80');
    gradient.addColorStop(1, warm ? '#d44a2618' : '#3245ba42');
    g.fillStyle = gradient;
    g.fillRect(0,0,W,H);
  }
  return canvas;
}

export function drawStroke(g: CanvasRenderingContext2D, stroke: DesignStroke) {
  const { points, color, size } = stroke;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.lineWidth = size;
  g.strokeStyle = color;
  g.beginPath();
  g.moveTo(points[0], points[1]);
  if (points.length === 2) g.lineTo(points[0]+0.01, points[1]);
  else for (let p = 2; p < points.length; p += 2) g.lineTo(points[p], points[p+1]);
  g.stroke();
}

export function fullArtwork(base: HTMLCanvasElement, strokes: DesignStroke[], moon?: DesignMoon) {
  const canvas = surface();
  paintArtwork(canvas.getContext('2d'),base,strokes,moon);
  return canvas;
}

export function paintArtwork(ctx: CanvasRenderingContext2D, base: HTMLCanvasElement, strokes: DesignStroke[], moon?: DesignMoon) {
  ctx.drawImage(base, 0, 0);
  if (moon) {
    ctx.save();
    const {x,y,radius} = moon;
    const fill = ctx.createRadialGradient(x-radius*.35,y-radius*.3,radius*.2,x,y,radius);
    fill.addColorStop(0,'#fffce0');
    fill.addColorStop(1,'#ffce7c');
    ctx.fillStyle = fill;
    ctx.shadowColor = '#ffc15e90';
    ctx.shadowBlur = radius * .35;
    ctx.beginPath(); ctx.arc(x,y,radius,0,Math.PI*2); ctx.fill();
    ctx.restore();
  }
  for (const stroke of strokes) drawStroke(ctx, stroke);
}
export async function approvedBitmap(v: DesignVersion, load: ImageLoader) {
  const base = await paintDesignBase(v, load);
  const full = fullArtwork(base, v.strokes, v.moon);
  const { x,y,width,height } = v.crop ?? {x:0,y:0,width:W,height:H};
  const image = surface(width,height);
  image.getContext('2d').drawImage(full, x,y,width,height,0,0,width,height);
  return new Promise<Blob>((resolve,reject) => image.toBlob(blob => blob
    ? resolve(blob) : reject(Error('Unable to save this approval.')), 'image/png'));
}

// Erase one complete stroke, including the space between sparsely sampled points.
export function strokeAt(strokes: DesignStroke[], x: number, y: number) {
  for (let n = strokes.length - 1; n >= 0; n--) {
    const {points, size} = strokes[n];
    for (let i = 0; i < points.length; i+=2) {
      const a = points[Math.max(0,i-2)], b = points[Math.max(0,i-2)+1];
      const dx = points[i]-a, dy = points[i+1]-b;
      const t = Math.min(1,Math.max(0, ((x-a)*dx + (y-b)*dy)/(dx*dx+dy*dy || 1)));
      if (Math.hypot(x-(a+dx*t), y-(b+dy*t)) <= size/2 + 10) return n;
    }
  }
  return -1;
}
