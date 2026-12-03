import zlib from 'node:zlib';

const WIDTH = 1032;
const HEIGHT = 336;
const MAX_CACHE_ENTRIES = 64;

const pngCache = new Map();

// Tabla CRC32 precalculada para construir chunks PNG estándar sin dependencias externas
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.allocUnsafe(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.allocUnsafe(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.allocUnsafe((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 6 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function parseHexRgb(hex, fallback) {
  const clean = typeof hex === 'string' ? hex.trim().replace(/^#/, '') : '';
  const valid = /^[0-9a-fA-F]{6}$/.test(clean) ? clean : fallback;
  return [
    parseInt(valid.slice(0, 2), 16),
    parseInt(valid.slice(2, 4), 16),
    parseInt(valid.slice(4, 6), 16)
  ];
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function mixRgb(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  ];
}

function blendPixel(rgba, idx, r, g, b, alpha) {
  if (alpha <= 0.002) return;
  const a = alpha > 1 ? 1 : alpha;
  const inv = 1 - a;
  rgba[idx] = clampByte(rgba[idx] * inv + r * a);
  rgba[idx + 1] = clampByte(rgba[idx + 1] * inv + g * a);
  rgba[idx + 2] = clampByte(rgba[idx + 2] * inv + b * a);
}

function sdRoundedRect(px, py, halfW, halfH, r) {
  const qx = Math.abs(px) - halfW + r;
  const qy = Math.abs(py) - halfH + r;
  const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return out + inside - r;
}

function buildStarPolygon(outerR, innerR) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? outerR : innerR;
    pts.push([rad * Math.cos(ang), rad * Math.sin(ang)]);
  }
  return pts;
}

// Distancia con signo exacta a un polígono 2D (negativo dentro, positivo fuera)
function sdPolygon(px, py, pts) {
  let d = Infinity;
  let s = 1;
  const n = pts.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i][0];
    const yi = pts[i][1];
    const xj = pts[j][0];
    const yj = pts[j][1];
    const ex = xj - xi;
    const ey = yj - yi;
    const wx = px - xi;
    const wy = py - yi;
    const denom = ex * ex + ey * ey || 1e-9;
    const proj = Math.max(0, Math.min(1, (wx * ex + wy * ey) / denom));
    const bx = wx - ex * proj;
    const by = wy - ey * proj;
    const distSq = bx * bx + by * by;
    if (distSq < d) d = distSq;

    const c1 = py >= yi;
    const c2 = py < yj;
    const c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) {
      s = -s;
    }
  }
  return s * Math.sqrt(d);
}

function drawBackground(rgba, bgRgb, accentRgb) {
  const darkCorner = [
    Math.max(8, bgRgb[0] * 0.65),
    Math.max(8, bgRgb[1] * 0.65),
    Math.max(10, bgRgb[2] * 0.65)
  ];
  const midSurface = [
    Math.min(255, bgRgb[0] + 10),
    Math.min(255, bgRgb[1] + 9),
    Math.min(255, bgRgb[2] + 11)
  ];
  const glowTint = mixRgb(accentRgb, [253, 224, 140], 0.35);

  const halfW = WIDTH / 2;
  const halfH = HEIGHT / 2;
  const borderHalfW = halfW - 18;
  const borderHalfH = halfH - 18;

  for (let y = 0; y < HEIGHT; y++) {
    const ny = (y - halfH) / halfH;
    const diagBase = (y / HEIGHT) * 0.45;
    for (let x = 0; x < WIDTH; x++) {
      const nx = (x - halfW) / halfW;
      const diag = (x / WIDTH) * 0.55 + diagBase;
      const radial = Math.max(0, 1 - Math.hypot(nx * 0.92, ny * 0.95));

      let base = mixRgb(darkCorner, midSurface, 0.35 + 0.45 * diag);
      base = mixRgb(base, glowTint, 0.08 * radial * radial);

      // Marco sutil dorado con esquinas redondeadas
      const dRect = sdRoundedRect(x - halfW + 0.5, y - halfH + 0.5, borderHalfW, borderHalfH, 24);
      const borderAlpha = smoothstep(1.2, 0.0, Math.abs(dRect) - 0.55) * 0.34;

      const idx = (y * WIDTH + x) * 4;
      rgba[idx] = clampByte(base[0] * (1 - borderAlpha) + glowTint[0] * borderAlpha);
      rgba[idx + 1] = clampByte(base[1] * (1 - borderAlpha) + glowTint[1] * borderAlpha);
      rgba[idx + 2] = clampByte(base[2] * (1 - borderAlpha) + glowTint[2] * borderAlpha);
      rgba[idx + 3] = 255;
    }
  }
}

function drawFilledStamp(rgba, cx, cy, r, accentRgb, starPts) {
  const champagne = mixRgb(accentRgb, [255, 244, 200], 0.68);
  const richGold = mixRgb(accentRgb, [251, 191, 36], 0.55);
  const bronze = mixRgb(accentRgb, [180, 105, 14], 0.62);
  const starInk = [24, 18, 12];

  const pad = Math.ceil(r + 16);
  const x0 = Math.max(0, Math.floor(cx - pad));
  const x1 = Math.min(WIDTH - 1, Math.ceil(cx + pad));
  const y0 = Math.max(0, Math.floor(cy - pad));
  const y1 = Math.min(HEIGHT - 1, Math.ceil(cy + pad));

  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dist = Math.hypot(dx, dy);
      const idx = (y * WIDTH + x) * 4;

      // Halo dorado exterior suave
      if (dist >= r - 1 && dist <= r + 14) {
        const g = Math.max(0, 1 - (dist - r) / 14);
        blendPixel(rgba, idx, richGold[0], richGold[1], richGold[2], g * g * 0.28);
      }

      if (dist <= r + 1.2) {
        const coinAlpha = smoothstep(1.0, -1.0, dist - r);
        const gradT = Math.max(0, Math.min(1, ((dx + dy) / (2 * r)) * 0.55 + 0.5));
        let col = gradT < 0.45
          ? mixRgb(champagne, richGold, gradT / 0.45)
          : mixRgb(richGold, bronze, (gradT - 0.45) / 0.55);

        // Borde brillante y aro grabado interior
        const rimAlpha = smoothstep(1.1, 0.0, Math.abs(dist - (r - 1.2)) - 0.4) * 0.65;
        col = mixRgb(col, [255, 250, 228], rimAlpha);

        const innerRing = smoothstep(1.0, 0.0, Math.abs(dist - r * 0.78) - 0.45) * 0.25;
        col = mixRgb(col, bronze, innerRing);

        // Estrella central oscura nítida
        const sdStar = sdPolygon(dx, dy, starPts);
        if (sdStar < 1.2) {
          const starAlpha = smoothstep(0.9, -0.9, sdStar);
          col = mixRgb(col, starInk, starAlpha * 0.94);
        }

        blendPixel(rgba, idx, col[0], col[1], col[2], coinAlpha);
      }
    }
  }
}

function drawEmptyStamp(rgba, cx, cy, r, accentRgb, starPts, isPrizeSlot) {
  const gold = mixRgb(accentRgb, [245, 196, 81], 0.5);
  const slotFill = [20, 20, 24];
  const slotCenter = [29, 28, 33];

  const pad = Math.ceil(r + (isPrizeSlot ? 14 : 6));
  const x0 = Math.max(0, Math.floor(cx - pad));
  const x1 = Math.min(WIDTH - 1, Math.ceil(cx + pad));
  const y0 = Math.max(0, Math.floor(cy - pad));
  const y1 = Math.min(HEIGHT - 1, Math.ceil(cy + pad));

  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dist = Math.hypot(dx, dy);
      const idx = (y * WIDTH + x) * 4;

      if (isPrizeSlot && dist >= r - 1 && dist <= r + 12) {
        const g = Math.max(0, 1 - (dist - r) / 12);
        blendPixel(rgba, idx, gold[0], gold[1], gold[2], g * g * 0.22);
      }

      if (dist <= r + 1.5) {
        const innerAlpha = smoothstep(1.0, -1.0, dist - (r - 1.0));
        const radial = Math.max(0, 1 - dist / r);
        let col = mixRgb(slotFill, slotCenter, radial * 0.65);

        // Silueta sutil de estrella en espacio pendiente
        const sdStar = sdPolygon(dx, dy, starPts);
        if (sdStar < 1.2) {
          const sAlpha = smoothstep(0.9, -0.9, sdStar);
          col = mixRgb(col, gold, sAlpha * (isPrizeSlot ? 0.34 : 0.14));
        }

        blendPixel(rgba, idx, col[0], col[1], col[2], innerAlpha * 0.88);

        // Borde exterior: sólido doble para meta final, punteado dorado elegante para el resto
        if (isPrizeSlot) {
          const ringOuter = smoothstep(1.1, 0.0, Math.abs(dist - (r - 1.2)) - 0.9);
          const ringInner = smoothstep(1.0, 0.0, Math.abs(dist - (r - 6.0)) - 0.5) * 0.45;
          blendPixel(rgba, idx, gold[0], gold[1], gold[2], Math.min(1, ringOuter * 0.8 + ringInner));
        } else {
          const ringBand = smoothstep(1.1, 0.0, Math.abs(dist - (r - 1.2)) - 0.8);
          if (ringBand > 0.01) {
            const theta = Math.atan2(dy, dx);
            const dashWave = Math.sin(theta * 14);
            const dashMask = smoothstep(-0.15, 0.25, dashWave);
            blendPixel(rgba, idx, gold[0], gold[1], gold[2], ringBand * dashMask * 0.52);
          }
        }
      }
    }
  }
}

function computeStampPositions(target) {
  const positions = [];
  if (target <= 6) {
    const cols = target;
    const maxW = 860;
    const maxDiam = Math.floor((maxW - (cols - 1) * 28) / cols);
    const r = Math.min(54, Math.max(28, Math.floor(maxDiam / 2)));
    const gap = Math.min(46, Math.max(18, Math.floor((maxW - cols * r * 2) / Math.max(1, cols - 1))));
    const stepX = r * 2 + gap;
    const startX = WIDTH / 2 - ((cols - 1) * stepX) / 2;
    for (let i = 0; i < cols; i++) {
      positions.push({ cx: startX + i * stepX, cy: HEIGHT / 2, r });
    }
    return positions;
  }

  const topCols = Math.ceil(target / 2);
  const bottomCols = target - topCols;
  const maxW = 860;
  const maxDiamX = Math.floor((maxW - (topCols - 1) * 24) / topCols);
  const r = Math.min(46, Math.max(24, Math.floor(maxDiamX / 2)));
  const colGap = Math.min(48, Math.max(18, Math.floor((maxW - topCols * r * 2) / Math.max(1, topCols - 1))));
  const stepX = r * 2 + colGap;
  const rowGap = Math.min(28, Math.max(14, Math.floor(240 - r * 4)));
  const offsetY = r + rowGap / 2;
  const yTop = HEIGHT / 2 - offsetY;
  const yBottom = HEIGHT / 2 + offsetY;

  const startTopX = WIDTH / 2 - ((topCols - 1) * stepX) / 2;
  for (let i = 0; i < topCols; i++) {
    positions.push({ cx: startTopX + i * stepX, cy: yTop, r });
  }

  const startBottomX = WIDTH / 2 - ((bottomCols - 1) * stepX) / 2;
  for (let i = 0; i < bottomCols; i++) {
    positions.push({ cx: startBottomX + i * stepX, cy: yBottom, r });
  }

  return positions;
}

/**
 * Genera una imagen PNG (1032x336) con la cuadrícula de sellos VIP dorados
 * lista para mostrarse en heroImage de Google Wallet sin dependencias nativas.
 */
export function renderWalletStampsPng({
  filled = 0,
  target = 10,
  bgHex = '#121214',
  accentHex = '#f59e0b'
} = {}) {
  const safeTarget = Math.max(1, Math.min(16, Math.round(Number(target) || 10)));
  const safeFilled = Math.max(0, Math.min(safeTarget, Math.round(Number(filled) || 0)));
  const bgRgb = parseHexRgb(bgHex, '121214');
  const accentRgb = parseHexRgb(accentHex, 'f59e0b');

  const cacheKey = `${safeFilled}|${safeTarget}|${bgRgb.join(',')}|${accentRgb.join(',')}`;
  const cached = pngCache.get(cacheKey);
  if (cached) return cached;

  const rgba = Buffer.allocUnsafe(WIDTH * HEIGHT * 4);
  drawBackground(rgba, bgRgb, accentRgb);

  const positions = computeStampPositions(safeTarget);
  const stampR = positions[0]?.r || 46;
  const starPts = buildStarPolygon(stampR * 0.48, stampR * 0.21);

  for (let i = 0; i < positions.length; i++) {
    const { cx, cy, r } = positions[i];
    if (i < safeFilled) {
      drawFilledStamp(rgba, cx, cy, r, accentRgb, starPts);
    } else {
      drawEmptyStamp(rgba, cx, cy, r, accentRgb, starPts, i === safeTarget - 1);
    }
  }

  const png = encodeRgbaPng(WIDTH, HEIGHT, rgba);
  if (pngCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = pngCache.keys().next().value;
    if (oldestKey !== undefined) pngCache.delete(oldestKey);
  }
  pngCache.set(cacheKey, png);
  return png;
}
