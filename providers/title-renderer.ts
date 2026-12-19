import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { SequenceTitle } from '../src/models/assets';

const run = promisify(execFile);
const cacheDir = path.join(os.tmpdir(), 'mediakie-title-cache');

const jxaScript = `
ObjC.import("AppKit");
ObjC.import("Foundation");

const env = $.NSProcessInfo.processInfo.environment;
const cfgPath = ObjC.unwrap(env.objectForKey($("TITLE_CFG_PATH")));
const outPath = ObjC.unwrap(env.objectForKey($("TITLE_OUT_PATH")));
const raw = $.NSString.stringWithContentsOfFileEncodingError($(cfgPath), $.NSUTF8StringEncoding, null);
const cfg = JSON.parse(ObjC.unwrap(raw));

function hexColor(hex, alpha) {
  const clean = String(hex || "#ffffff").replace("#", "");
  const full = clean.length === 3 ? clean.split("").map(c => c + c).join("") : clean;
  const r = parseInt(full.slice(0, 2) || "ff", 16) / 255;
  const g = parseInt(full.slice(2, 4) || "ff", 16) / 255;
  const b = parseInt(full.slice(4, 6) || "ff", 16) / 255;
  return $.NSColor.colorWithCalibratedRedGreenBlueAlpha(r, g, b, alpha);
}

const w = cfg.width;
const h = cfg.height;
const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
  null, w, h, 8, 4, true, false, $.NSCalibratedRGBColorSpace, 0, 0
);
const ctx = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep);
$.NSGraphicsContext.saveGraphicsState;
$.NSGraphicsContext.setCurrentContext(ctx);
$.NSColor.clearColor.set;
$.NSRectFill({ origin: { x: 0, y: 0 }, size: { width: w, height: h } });

const scale = h / 720;
const fontPx = Math.max(12, Math.round((cfg.fontSize || 36) * scale));
const font = cfg.style === "minimal"
  ? $.NSFont.systemFontOfSizeWeight(fontPx, $.NSFontWeightMedium)
  : $.NSFont.boldSystemFontOfSize(fontPx);

const para = $.NSMutableParagraphStyle.alloc.init;
para.setAlignment(cfg.style === "lower-third" ? $.NSTextAlignmentLeft : $.NSTextAlignmentCenter);
para.setLineBreakMode($.NSLineBreakByWordWrapping);

const shadow = $.NSShadow.alloc.init;
shadow.setShadowColor($.NSColor.colorWithCalibratedRedGreenBlueAlpha(0, 0, 0, 0.72));
shadow.setShadowOffset({ width: 0, height: -2 * scale });
shadow.setShadowBlurRadius(6 * scale);

const attrs = $.NSMutableDictionary.dictionary;
attrs.setObjectForKey(font, $.NSFontAttributeName);
attrs.setObjectForKey(hexColor(cfg.color || "#ffffff", 1), $.NSForegroundColorAttributeName);
attrs.setObjectForKey(para, $.NSParagraphStyleAttributeName);
attrs.setObjectForKey(shadow, $.NSShadowAttributeName);

const textStr = $(String(cfg.text || ""));
const maxTextW = Math.max(100, w * 0.84);
const drawCtx = $.NSStringDrawingContext.alloc.init;
const measured = textStr.boundingRectWithSizeOptionsAttributesContext(
  { width: maxTextW, height: h * 0.8 },
  $.NSStringDrawingUsesLineFragmentOrigin | $.NSStringDrawingUsesFontLeading,
  attrs,
  drawCtx
);
const tw = Math.ceil(measured.size.width) + 4;
const th = Math.ceil(measured.size.height) + 4;

const padX = Math.round(22 * scale);
const padY = Math.round(12 * scale);
const bw = tw + padX * 2;
const bh = th + padY * 2;

let cx = w / 2 + ((cfg.x || 0) / 100) * w;
let cy = h * 0.5 - ((cfg.y || 0) / 100) * h;
if (cfg.style === "lower-third") {
  cx = w * 0.08 + bw / 2 + ((cfg.x || 0) / 100) * w;
  cy = h * 0.16 - ((cfg.y || 0) / 100) * h;
} else if (cfg.style === "lyric-pill") {
  cy = h * 0.13 - ((cfg.y || 0) / 100) * h;
}

const bx = Math.max(8 * scale, Math.min(w - bw - 8 * scale, cx - bw / 2));
const by = Math.max(8 * scale, Math.min(h - bh - 8 * scale, cy - bh / 2));

const bgAlpha = cfg.style === "minimal" ? 0 : Math.max(0, Math.min(1, cfg.bgOpacity ?? 0.65));
if (bgAlpha > 0.01) {
  hexColor(cfg.bgColor || "#000000", bgAlpha).set;
  const radius = cfg.style === "lyric-pill" ? Math.min(bh / 2, 24 * scale) : 12 * scale;
  const path = $.NSBezierPath.bezierPathWithRoundedRectXRadiusYRadius(
    { origin: { x: bx, y: by }, size: { width: bw, height: bh } },
    radius,
    radius
  );
  path.fill;
}

if (cfg.style === "lower-third" && bgAlpha > 0.01) {
  hexColor("#8b5cf6", 0.95).set;
  $.NSRectFill({ origin: { x: bx, y: by + 6 * scale }, size: { width: Math.max(3, 5 * scale), height: Math.max(8, bh - 12 * scale) } });
}

textStr.drawWithRectOptionsAttributesContext(
  { origin: { x: bx + padX, y: by + padY }, size: { width: tw, height: th } },
  $.NSStringDrawingUsesLineFragmentOrigin | $.NSStringDrawingUsesFontLeading,
  attrs,
  drawCtx
);

$.NSGraphicsContext.restoreGraphicsState;
const pngData = rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({}));
pngData.writeToFileAtomically($(outPath), true);
`;

export async function renderTitlePng(
  title: Pick<SequenceTitle, 'text' | 'style' | 'fontSize' | 'color' | 'bgColor' | 'bgOpacity' | 'x' | 'y'>,
  width: number,
  height: number,
  outPath: string,
): Promise<boolean> {
  if (process.platform !== 'darwin') return false;
  await fs.mkdir(cacheDir, { recursive: true });
  const key = createHash('sha256')
    .update(
      JSON.stringify([
        'title-png-v1',
        title.text,
        title.style,
        title.fontSize ?? 36,
        title.color || '#ffffff',
        title.bgColor || '#000000',
        title.bgOpacity ?? 0.65,
        title.x ?? 0,
        title.y ?? 0,
        width,
        height,
      ]),
    )
    .digest('hex');

  const cachedPng = path.join(cacheDir, `${key}.png`);
  const exists = await fs
    .stat(cachedPng)
    .then((s) => s.size > 0)
    .catch(() => false);

  if (!exists) {
    const cfgPath = path.join(cacheDir, `${key}.json`);
    const tmpOut = path.join(cacheDir, `${key}.tmp.png`);
    await fs.writeFile(
      cfgPath,
      JSON.stringify({
        text: title.text,
        style: title.style,
        fontSize: title.fontSize ?? 36,
        color: title.color || '#ffffff',
        bgColor: title.bgColor || '#000000',
        bgOpacity: title.bgOpacity ?? 0.65,
        x: title.x ?? 0,
        y: title.y ?? 0,
        width,
        height,
      }),
    );
    try {
      await run('osascript', ['-l', 'JavaScript', '-e', jxaScript], {
        env: { ...process.env, TITLE_CFG_PATH: cfgPath, TITLE_OUT_PATH: tmpOut },
        timeout: 15000,
      });
      await fs.rename(tmpOut, cachedPng);
    } finally {
      await fs.unlink(cfgPath).catch(() => {});
      await fs.unlink(tmpOut).catch(() => {});
    }
  }

  await fs.copyFile(cachedPng, outPath);
  return true;
}
