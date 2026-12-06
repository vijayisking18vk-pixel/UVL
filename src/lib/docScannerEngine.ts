import { PDFDocument, PageSizes } from 'pdf-lib';
import * as jspdfPkg from 'jspdf';
import jsQR from 'jsqr';
import * as pdfjsLib from 'pdfjs-dist';
import { ScannerFilterPreset, ScannerPoint } from '../types/index.ts';

if (typeof window !== 'undefined') {
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;
  } catch {
    // Worker setup ignored if already configured
  }
}

type JsPDFConstructor = typeof import('jspdf').jsPDF;
const JsPDFClass = ((jspdfPkg as any).jsPDF || (jspdfPkg as any).default) as JsPDFConstructor;

// ==========================================
// DATA URL / IMAGE HELPERS
// ==========================================

export function decodeBase64ToUint8Array(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeUint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function dataUrlToBytes(dataUrl: string): { bytes: Uint8Array; mime: 'image/png' | 'image/jpeg' } {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/s);
  if (!match) {
    throw new Error('Invalid image Data URL');
  }
  const rawMime = match[1].toLowerCase();
  const mime: 'image/png' | 'image/jpeg' = rawMime.includes('png') ? 'image/png' : 'image/jpeg';
  return {
    bytes: decodeBase64ToUint8Array(match[2]),
    mime
  };
}

export async function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file as Data URL'));
    reader.readAsDataURL(file);
  });
}

export async function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

export async function dataUrlToImageData(
  dataUrl: string,
  maxDimension: number = 2200
): Promise<{ data: Uint8ClampedArray; width: number; height: number }> {
  const img = await loadImageElement(dataUrl);
  let w = img.naturalWidth || img.width || 1;
  let h = img.naturalHeight || img.height || 1;
  if (Math.max(w, h) > maxDimension) {
    const scale = maxDimension / Math.max(w, h);
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  return { data: imgData.data, width: w, height: h };
}

export function rgbaToDataUrl(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  mime: 'image/png' | 'image/jpeg' = 'image/png',
  quality: number = 0.92
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  const clamped = new Uint8ClampedArray(rgba);
  const imageData = new ImageData(clamped, width, height);
  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL(mime, quality);
}

// ==========================================
// 1. GEOMETRY, EDGE DETECTION & HOMOGRAPHY
// ==========================================

/**
 * Orders 4 arbitrary corner points clockwise as [TopLeft, TopRight, BottomRight, BottomLeft].
 */
export function orderQuadCorners(
  pts: ScannerPoint[]
): [ScannerPoint, ScannerPoint, ScannerPoint, ScannerPoint] {
  if (pts.length !== 4) {
    throw new Error('Quad must contain exactly 4 points');
  }
  const bySum = [...pts].sort((a, b) => a.x + a.y - (b.x + b.y));
  const tl = bySum[0];
  const br = bySum[3];
  const remaining = [bySum[1], bySum[2]].sort((a, b) => a.x - a.y - (b.x - b.y));
  const bl = remaining[0];
  const tr = remaining[1];
  return [tl, tr, br, bl];
}

/**
 * Solves 8x8 linear system to find planar projective homography matrix H (9 floats, H[8]=1)
 * mapping 4 points from `fromPts` -> `toPts`.
 */
export function solveHomography(
  fromPts: Array<{ x: number; y: number }>,
  toPts: Array<{ x: number; y: number }>
): number[] {
  if (fromPts.length !== 4 || toPts.length !== 4) {
    throw new Error('solveHomography requires 4 point pairs');
  }

  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const sx = fromPts[i].x;
    const sy = fromPts[i].y;
    const dx = toPts[i].x;
    const dy = toPts[i].y;
    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
    b.push(dx);
    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
    b.push(dy);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(A[col][col]);
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(A[r][col]) > maxVal) {
        maxVal = Math.abs(A[r][col]);
        pivotRow = r;
      }
    }
    if (maxVal < 1e-10) {
      return [1, 0, 0, 0, 1, 0, 0, 0, 1];
    }
    if (pivotRow !== col) {
      [A[col], A[pivotRow]] = [A[pivotRow], A[col]];
      [b[col], b[pivotRow]] = [b[pivotRow], b[col]];
    }

    const pivot = A[col][col];
    for (let c = col; c < n; c++) A[col][c] /= pivot;
    b[col] /= pivot;

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = A[r][col];
      if (factor === 0) continue;
      for (let c = col; c < n; c++) {
        A[r][c] -= factor * A[col][c];
      }
      b[r] -= factor * b[col];
    }
  }

  return [b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], 1];
}

/**
 * Computes ideal output pixel dimensions preserving document aspect ratio from normalized corners.
 */
export function computeWarpedDimensions(
  srcW: number,
  srcH: number,
  quad: [ScannerPoint, ScannerPoint, ScannerPoint, ScannerPoint],
  maxDimension: number = 1800
): { width: number; height: number } {
  const [tl, tr, br, bl] = orderQuadCorners(quad);
  const topW = Math.hypot((tr.x - tl.x) * srcW, (tr.y - tl.y) * srcH);
  const botW = Math.hypot((br.x - bl.x) * srcW, (br.y - bl.y) * srcH);
  const leftH = Math.hypot((bl.x - tl.x) * srcW, (bl.y - tl.y) * srcH);
  const rightH = Math.hypot((br.x - tr.x) * srcW, (br.y - tr.y) * srcH);

  let width = Math.max(64, Math.round((topW + botW) / 2));
  let height = Math.max(64, Math.round((leftH + rightH) / 2));

  if (Math.max(width, height) > maxDimension) {
    const scale = maxDimension / Math.max(width, height);
    width = Math.max(64, Math.round(width * scale));
    height = Math.max(64, Math.round(height * scale));
  }
  return { width, height };
}

/**
 * Pure RGBA perspective warp using projective homography and bilinear interpolation.
 */
export function warpRGBAImageData(
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  normalizedQuad: [ScannerPoint, ScannerPoint, ScannerPoint, ScannerPoint],
  dstW: number,
  dstH: number
): Uint8ClampedArray {
  const clampedQuad = orderQuadCorners(
    normalizedQuad.map(p => ({
      x: Math.min(0.999, Math.max(0.001, p.x)),
      y: Math.min(0.999, Math.max(0.001, p.y))
    }))
  );

  const srcPts = clampedQuad.map(p => ({
    x: p.x * (srcW - 1),
    y: p.y * (srcH - 1)
  }));

  const dstPts = [
    { x: 0, y: 0 },
    { x: dstW - 1, y: 0 },
    { x: dstW - 1, y: dstH - 1 },
    { x: 0, y: dstH - 1 }
  ];

  // Backward homography: destination pixel -> source pixel
  const H = solveHomography(dstPts, srcPts);
  const out = new Uint8ClampedArray(dstW * dstH * 4);

  for (let y = 0; y < dstH; y++) {
    for (let x = 0; x < dstW; x++) {
      const denom = H[6] * x + H[7] * y + H[8];
      const sx = denom !== 0 ? (H[0] * x + H[1] * y + H[2]) / denom : 0;
      const sy = denom !== 0 ? (H[3] * x + H[4] * y + H[5]) / denom : 0;

      const x0 = Math.max(0, Math.min(srcW - 2, Math.floor(sx)));
      const y0 = Math.max(0, Math.min(srcH - 2, Math.floor(sy)));
      const fx = Math.max(0, Math.min(1, sx - x0));
      const fy = Math.max(0, Math.min(1, sy - y0));

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = (y0 * srcW + (x0 + 1)) * 4;
      const i01 = ((y0 + 1) * srcW + x0) * 4;
      const i11 = ((y0 + 1) * srcW + (x0 + 1)) * 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const di = (y * dstW + x) * 4;
      out[di] = Math.round(src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11);
      out[di + 1] = Math.round(src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11);
      out[di + 2] = Math.round(src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11);
      out[di + 3] = Math.round(src[i00 + 3] * w00 + src[i10 + 3] * w10 + src[i01 + 3] * w01 + src[i11 + 3] * w11);
    }
  }

  return out;
}

/**
 * Estimates document sheet corners using Sobel gradient projections with clean margin fallback.
 */
export function detectDocumentEdgesRGBA(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): [ScannerPoint, ScannerPoint, ScannerPoint, ScannerPoint] {
  const defaultQuad: [ScannerPoint, ScannerPoint, ScannerPoint, ScannerPoint] = [
    { x: 0.04, y: 0.04 },
    { x: 0.96, y: 0.04 },
    { x: 0.96, y: 0.96 },
    { x: 0.04, y: 0.96 }
  ];

  if (width < 16 || height < 16) return defaultQuad;

  // Compute luminance buffer on a coarse grid up to 160px wide
  const step = Math.max(1, Math.floor(Math.max(width, height) / 140));
  const gw = Math.floor(width / step);
  const gh = Math.floor(height / step);
  if (gw < 10 || gh < 10) return defaultQuad;

  const luma = new Float32Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) {
    const sy = gy * step;
    for (let gx = 0; gx < gw; gx++) {
      const idx = (sy * width + gx * step) * 4;
      luma[gy * gw + gx] = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
    }
  }

  // Row and column gradient profile
  const rowGrad = new Float32Array(gh);
  const colGrad = new Float32Array(gw);
  let totalEnergy = 0;

  for (let y = 1; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) {
      const gxVal = Math.abs(luma[y * gw + x + 1] - luma[y * gw + x - 1]);
      const gyVal = Math.abs(luma[(y + 1) * gw + x] - luma[(y - 1) * gw + x]);
      rowGrad[y] += gyVal;
      colGrad[x] += gxVal;
      totalEnergy += gxVal + gyVal;
    }
  }

  const avgCellEnergy = totalEnergy / (gw * gh);
  if (avgCellEnergy < 3.5) {
    return defaultQuad;
  }

  const peakInWindow = (arr: Float32Array, start: number, end: number, fallbackIdx: number) => {
    let bestIdx = fallbackIdx;
    let bestVal = 0;
    for (let i = Math.max(1, start); i < Math.min(arr.length - 1, end); i++) {
      if (arr[i] > bestVal) {
        bestVal = arr[i];
        bestIdx = i;
      }
    }
    // Require clear border peak
    return bestVal > avgCellEnergy * arr.length * 0.35 ? bestIdx : fallbackIdx;
  };

  const leftIdx = peakInWindow(colGrad, 1, Math.floor(gw * 0.35), Math.round(gw * 0.04));
  const rightIdx = peakInWindow(colGrad, Math.floor(gw * 0.65), gw - 1, Math.round(gw * 0.96));
  const topIdx = peakInWindow(rowGrad, 1, Math.floor(gh * 0.35), Math.round(gh * 0.04));
  const bottomIdx = peakInWindow(rowGrad, Math.floor(gh * 0.65), gh - 1, Math.round(gh * 0.96));

  const left = Math.min(0.35, Math.max(0.02, leftIdx / gw));
  const right = Math.max(0.65, Math.min(0.98, rightIdx / gw));
  const top = Math.min(0.35, Math.max(0.02, topIdx / gh));
  const bottom = Math.max(0.65, Math.min(0.98, bottomIdx / gh));

  return [
    { x: Number(left.toFixed(3)), y: Number(top.toFixed(3)) },
    { x: Number(right.toFixed(3)), y: Number(top.toFixed(3)) },
    { x: Number(right.toFixed(3)), y: Number(bottom.toFixed(3)) },
    { x: Number(left.toFixed(3)), y: Number(bottom.toFixed(3)) }
  ];
}

export async function detectDocumentEdgesDataUrl(
  dataUrl: string
): Promise<[ScannerPoint, ScannerPoint, ScannerPoint, ScannerPoint]> {
  const { data, width, height } = await dataUrlToImageData(dataUrl, 640);
  return detectDocumentEdgesRGBA(data, width, height);
}

export async function warpPerspectiveDataUrl(
  dataUrl: string,
  quad: [ScannerPoint, ScannerPoint, ScannerPoint, ScannerPoint],
  opts?: { maxDimension?: number; mime?: 'image/png' | 'image/jpeg'; quality?: number }
): Promise<{ dataUrl: string; width: number; height: number }> {
  const { data, width, height } = await dataUrlToImageData(dataUrl, opts?.maxDimension || 2200);
  const dstSize = computeWarpedDimensions(width, height, quad, opts?.maxDimension || 1800);
  const warped = warpRGBAImageData(data, width, height, quad, dstSize.width, dstSize.height);
  return {
    dataUrl: rgbaToDataUrl(warped, dstSize.width, dstSize.height, opts?.mime || 'image/jpeg', opts?.quality || 0.92),
    width: dstSize.width,
    height: dstSize.height
  };
}

export async function rotateDataUrl90(dataUrl: string, clockwise: boolean = true): Promise<string> {
  const img = await loadImageElement(dataUrl);
  const w = img.naturalWidth || img.width || 1;
  const h = img.naturalHeight || img.height || 1;
  const canvas = document.createElement('canvas');
  canvas.width = h;
  canvas.height = w;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((clockwise ? 90 : -90) * (Math.PI / 180));
  ctx.drawImage(img, -w / 2, -h / 2);
  return canvas.toDataURL('image/jpeg', 0.93);
}

// ==========================================
// 2. DOCUMENT ENHANCEMENT FILTERS (9 PRESETS)
// ==========================================

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function computeOtsuThreshold(luma: Uint8Array): number {
  const hist = new Int32Array(256);
  for (let i = 0; i < luma.length; i++) hist[luma[i]]++;

  const total = luma.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let bestT = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;

    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      bestT = t;
    }
  }
  return bestT;
}

/**
 * Builds O(W*H) summed-area table for fast adaptive window thresholding (`bw2`) & paper estimation.
 */
function buildIntegralImage(luma: Uint8Array, width: number, height: number): Float64Array {
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));
  for (let y = 1; y <= height; y++) {
    let rowSum = 0;
    const srcRowOffset = (y - 1) * width;
    const curRowOffset = y * stride;
    const prevRowOffset = (y - 1) * stride;
    for (let x = 1; x <= width; x++) {
      rowSum += luma[srcRowOffset + (x - 1)];
      integral[curRowOffset + x] = integral[prevRowOffset + x] + rowSum;
    }
  }
  return integral;
}

function getLocalWindowMean(
  integral: Float64Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number
): number {
  const stride = width + 1;
  const x1 = Math.max(0, cx - radius);
  const y1 = Math.max(0, cy - radius);
  const x2 = Math.min(width - 1, cx + radius);
  const y2 = Math.min(height - 1, cy + radius);
  const count = (x2 - x1 + 1) * (y2 - y1 + 1);
  const sum =
    integral[(y2 + 1) * stride + (x2 + 1)] -
    integral[y1 * stride + (x2 + 1)] -
    integral[(y2 + 1) * stride + x1] +
    integral[y1 * stride + x1];
  return sum / Math.max(1, count);
}

/**
 * Applies any of the 9 DocScanner enhancement presets plus fine brightness/contrast/intensity controls.
 */
export function applyScannerFilterRGBA(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  preset: ScannerFilterPreset,
  opts?: { intensity?: number; brightness?: number; contrast?: number }
): Uint8ClampedArray {
  const intensity = Math.max(0, Math.min(1, opts?.intensity ?? 1));
  const brightness = Math.max(-100, Math.min(100, opts?.brightness ?? 0)) * 2.55;
  const contrastFactor = Math.pow((100 + Math.max(-80, Math.min(100, opts?.contrast ?? 0))) / 100, 1.5);

  const pixelCount = width * height;
  const out = new Uint8ClampedArray(rgba.length);
  const luma = new Uint8Array(pixelCount);

  for (let i = 0; i < pixelCount; i++) {
    const p = i * 4;
    luma[i] = Math.round(0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]);
  }

  // Estimate bright paper white-point (90th percentile luma) for magic_color / color_1 / eco
  let paperWhite = 240;
  let otsuThresh = 128;
  let integral: Float64Array | null = null;

  if (preset === 'magic_color' || preset === 'color_1' || preset === 'grayscale' || preset === 'eco') {
    const hist = new Int32Array(256);
    for (let i = 0; i < pixelCount; i++) hist[luma[i]]++;
    const target90 = Math.floor(pixelCount * 0.9);
    let acc = 0;
    for (let b = 0; b < 256; b++) {
      acc += hist[b];
      if (acc >= target90) {
        paperWhite = Math.max(150, Math.min(252, b));
        break;
      }
    }
  }

  if (preset === 'bw') {
    otsuThresh = computeOtsuThreshold(luma);
  } else if (preset === 'bw2') {
    integral = buildIntegralImage(luma, width, height);
  }

  const adaptiveRadius = Math.max(8, Math.round(Math.min(width, height) * 0.04));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const p = idx * 4;
      const r0 = rgba[p];
      const g0 = rgba[p + 1];
      const b0 = rgba[p + 2];
      const a0 = rgba[p + 3];
      const y0 = luma[idx];

      let fr = r0;
      let fg = g0;
      let fb = b0;

      switch (preset) {
        case 'original': {
          break;
        }
        case 'magic_color': {
          // Normalize illumination toward paper white while amplifying ink contrast & saturation
          const normScale = 255 / paperWhite;
          let nr = r0 * normScale;
          let ng = g0 * normScale;
          let nb = b0 * normScale;
          const lum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
          // Push bright neutral paper cleanly toward pure white while deepening inks
          if (lum > 188 && Math.max(nr, ng, nb) - Math.min(nr, ng, nb) < 35) {
            nr = 255;
            ng = 255;
            nb = 255;
          } else {
            const stretch = 1.38;
            nr = (nr - 128) * stretch + 122;
            ng = (ng - 128) * stretch + 122;
            nb = (nb - 128) * stretch + 122;
          }
          fr = clampByte(nr);
          fg = clampByte(ng);
          fb = clampByte(nb);
          break;
        }
        case 'color_1': {
          const scale = 255 / Math.max(170, paperWhite);
          const avg = (r0 + g0 + b0) / 3;
          const sat = 1.28;
          fr = clampByte(((r0 - avg) * sat + avg) * scale * 1.05 - 8);
          fg = clampByte(((g0 - avg) * sat + avg) * scale * 1.05 - 8);
          fb = clampByte(((b0 - avg) * sat + avg) * scale * 1.05 - 8);
          break;
        }
        case 'bw': {
          const val = y0 >= otsuThresh ? 255 : 0;
          fr = val;
          fg = val;
          fb = val;
          break;
        }
        case 'bw2': {
          // Local adaptive shadow removal via integral image
          const localMean = integral ? getLocalWindowMean(integral, width, height, x, y, adaptiveRadius) : 128;
          const val = y0 < localMean * 0.87 ? 0 : 255;
          fr = val;
          fg = val;
          fb = val;
          break;
        }
        case 'grayscale': {
          const lifted = y0 * (255 / Math.max(170, paperWhite));
          const stretched = clampByte((lifted - 128) * 1.25 + 128);
          fr = stretched;
          fg = stretched;
          fb = stretched;
          break;
        }
        case 'high_contrast': {
          const gain = 1.85;
          fr = clampByte((r0 - 120) * gain + 125);
          fg = clampByte((g0 - 120) * gain + 125);
          fb = clampByte((b0 - 120) * gain + 125);
          break;
        }
        case 'eco': {
          // Toner saver: push bright paper to 255, lift deep blacks to #444444 (68)
          const norm = y0 * (255 / Math.max(165, paperWhite));
          let outGray: number;
          if (norm > 185) {
            outGray = 255;
          } else {
            outGray = clampByte(72 + (norm / 185) * 145);
          }
          fr = outGray;
          fg = outGray;
          fb = outGray;
          break;
        }
        case 'vintage': {
          fr = clampByte(r0 * 0.393 + g0 * 0.769 + b0 * 0.189);
          fg = clampByte(r0 * 0.349 + g0 * 0.686 + b0 * 0.168);
          fb = clampByte(r0 * 0.272 + g0 * 0.534 + b0 * 0.131);
          break;
        }
      }

      // Blend filter preset intensity with original pixel
      let rMix = r0 + (fr - r0) * intensity;
      let gMix = g0 + (fg - g0) * intensity;
      let bMix = b0 + (fb - b0) * intensity;

      // Apply user fine-tuning brightness & contrast
      if (brightness !== 0 || contrastFactor !== 1) {
        rMix = (rMix - 128) * contrastFactor + 128 + brightness;
        gMix = (gMix - 128) * contrastFactor + 128 + brightness;
        bMix = (bMix - 128) * contrastFactor + 128 + brightness;
      }

      out[p] = clampByte(rMix);
      out[p + 1] = clampByte(gMix);
      out[p + 2] = clampByte(bMix);
      out[p + 3] = a0;
    }
  }

  return out;
}

export async function applyScannerFilterToDataUrl(
  dataUrl: string,
  preset: ScannerFilterPreset,
  opts?: { intensity?: number; brightness?: number; contrast?: number; maxDimension?: number }
): Promise<string> {
  const { data, width, height } = await dataUrlToImageData(dataUrl, opts?.maxDimension || 1900);
  const filtered = applyScannerFilterRGBA(data, width, height, preset, opts);
  return rgbaToDataUrl(filtered, width, height, 'image/jpeg', 0.92);
}

// ==========================================
// 3. ID CARD COMPOSER & BOOK SPREAD SPLITTER
// ==========================================

/**
 * Arranges Front and Back ID card captures onto one clean portrait A4 sheet.
 */
export async function composeIdCardDataUrl(frontDataUrl: string, backDataUrl: string): Promise<string> {
  const [frontImg, backImg] = await Promise.all([
    loadImageElement(frontDataUrl),
    loadImageElement(backDataUrl)
  ]);

  const pageW = 1240;
  const pageH = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = pageW;
  canvas.height = pageH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, pageW, pageH);

  const drawSlot = (img: HTMLImageElement, topY: number, slotH: number) => {
    const padX = 110;
    const maxW = pageW - padX * 2;
    const maxH = slotH;
    const aspect = (img.naturalWidth || img.width || 1) / Math.max(1, img.naturalHeight || img.height || 1);
    let drawW = maxW;
    let drawH = drawW / aspect;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * aspect;
    }
    const x = Math.round((pageW - drawW) / 2);
    const y = Math.round(topY + (slotH - drawH) / 2);
    ctx.drawImage(img, x, y, drawW, drawH);
    ctx.strokeStyle = '#E5E5E7';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, drawW, drawH);
  };

  drawSlot(frontImg, 130, 660);
  drawSlot(backImg, 930, 660);

  return canvas.toDataURL('image/jpeg', 0.93);
}

/**
 * Splits a two-page book spread horizontally into left and right single-page scans.
 */
export async function splitBookSpreadDataUrl(spreadDataUrl: string): Promise<[string, string]> {
  const img = await loadImageElement(spreadDataUrl);
  const w = img.naturalWidth || img.width || 2;
  const h = img.naturalHeight || img.height || 1;
  const halfW = Math.floor(w / 2);

  const renderHalf = (sx: number, sw: number) => {
    const c = document.createElement('canvas');
    c.width = sw;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');
    ctx.drawImage(img, sx, 0, sw, h, 0, 0, sw, h);
    return c.toDataURL('image/jpeg', 0.92);
  };

  return [renderHalf(0, halfW), renderHalf(halfW, w - halfW)];
}

// ==========================================
// 4. SIGNATURE & STAMP ENGINE (RASTER + PDF)
// ==========================================

/**
 * Strips light paper background to alpha=0 and optionally recolors ink + flips signature RGBA buffer.
 */
export function processSignatureRGBA(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  opts?: {
    threshold?: number;
    inkColor?: [number, number, number] | null;
    flipH?: boolean;
    flipV?: boolean;
  }
): Uint8ClampedArray {
  const threshold = Math.max(40, Math.min(250, opts?.threshold ?? 185));
  const out = new Uint8ClampedArray(rgba.length);

  for (let y = 0; y < height; y++) {
    const sy = opts?.flipV ? height - 1 - y : y;
    for (let x = 0; x < width; x++) {
      const sx = opts?.flipH ? width - 1 - x : x;
      const si = (sy * width + sx) * 4;
      const di = (y * width + x) * 4;

      const r = rgba[si];
      const g = rgba[si + 1];
      const b = rgba[si + 2];
      const a = rgba[si + 3];

      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      if (a === 0 || lum >= threshold) {
        out[di] = 0;
        out[di + 1] = 0;
        out[di + 2] = 0;
        out[di + 3] = 0;
      } else {
        // Smooth anti-aliased edge transparency near threshold
        const edgeRatio = Math.min(1, Math.max(0.25, (threshold - lum) / Math.max(15, threshold * 0.25)));
        const outAlpha = Math.round(a * edgeRatio);
        if (opts?.inkColor) {
          out[di] = opts.inkColor[0];
          out[di + 1] = opts.inkColor[1];
          out[di + 2] = opts.inkColor[2];
        } else {
          out[di] = r;
          out[di + 1] = g;
          out[di + 2] = b;
        }
        out[di + 3] = outAlpha;
      }
    }
  }
  return out;
}

export async function processSignatureDataUrl(
  dataUrl: string,
  opts?: {
    threshold?: number;
    inkColor?: [number, number, number] | null;
    flipH?: boolean;
    flipV?: boolean;
  }
): Promise<string> {
  const { data, width, height } = await dataUrlToImageData(dataUrl, 1200);
  const processed = processSignatureRGBA(data, width, height, opts);
  return rgbaToDataUrl(processed, width, height, 'image/png', 1);
}

/**
 * Composites a transparent signature PNG onto a raster page Data URL at normalized coords.
 */
export async function stampSignatureOnDataUrl(
  pageDataUrl: string,
  signatureDataUrl: string,
  placement: { normX: number; normY: number; normWidth: number; normHeight: number; opacity?: number }
): Promise<string> {
  const [pageImg, sigImg] = await Promise.all([
    loadImageElement(pageDataUrl),
    loadImageElement(signatureDataUrl)
  ]);

  const w = pageImg.naturalWidth || pageImg.width || 1;
  const h = pageImg.naturalHeight || pageImg.height || 1;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable');

  ctx.drawImage(pageImg, 0, 0, w, h);
  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0.05, placement.opacity ?? 1));
  ctx.drawImage(
    sigImg,
    placement.normX * w,
    placement.normY * h,
    placement.normWidth * w,
    placement.normHeight * h
  );
  ctx.restore();

  return canvas.toDataURL('image/jpeg', 0.93);
}

/**
 * Vector-embeds a PNG signature directly onto an existing PDF without flattening text,
 * converting normalized top-left browser coords to PDF bottom-left coordinates.
 */
export async function signExistingPdfBytes(
  pdfBytes: Uint8Array | ArrayBuffer,
  placement: {
    pngBytes: Uint8Array | ArrayBuffer;
    pageIndices: number[]; // 0-based page indices
    normX: number;
    normY: number;
    normWidth: number;
    normHeight: number;
    opacity?: number;
  }
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(pdfBytes);
  const embeddedSig = await pdfDoc.embedPng(placement.pngBytes);
  const pages = pdfDoc.getPages();

  for (const pageIdx of placement.pageIndices) {
    if (pageIdx < 0 || pageIdx >= pages.length) continue;
    const page = pages[pageIdx];
    const { width: pageW, height: pageH } = page.getSize();
    const drawW = Math.max(12, placement.normWidth * pageW);
    const drawH = Math.max(12, placement.normHeight * pageH);
    const drawX = Math.max(0, Math.min(pageW - drawW, placement.normX * pageW));
    const drawY = Math.max(0, Math.min(pageH - drawH, pageH * (1 - placement.normY) - drawH));

    page.drawImage(embeddedSig, {
      x: drawX,
      y: drawY,
      width: drawW,
      height: drawH,
      opacity: placement.opacity ?? 1
    });
  }

  return await pdfDoc.save();
}

// ==========================================
// 5. QR CODE SCANNER & DECODER (jsQR)
// ==========================================

export function decodeQrFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number
): {
  text: string;
  cornerPoints: Array<{ x: number; y: number }>;
} | null {
  const code = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' });
  if (!code) return null;
  return {
    text: code.data,
    cornerPoints: [
      code.location.topLeftCorner,
      code.location.topRightCorner,
      code.location.bottomRightCorner,
      code.location.bottomLeftCorner
    ]
  };
}

export async function decodeQrFromDataUrl(
  dataUrl: string
): Promise<{ text: string; cornerPoints: Array<{ x: number; y: number }> } | null> {
  const { data, width, height } = await dataUrlToImageData(dataUrl, 1600);
  return decodeQrFromImageData(data, width, height);
}

// ==========================================
// 6. OCR ENGINE (TESSERACT.JS + OPTIONAL GEMINI CLEANUP)
// ==========================================

export async function extractTextFromImage(
  imageSource: string | Blob,
  opts?: {
    lang?: string;
    onProgress?: (progress: number, status: string) => void;
  }
): Promise<{ text: string; confidence: number }> {
  const { createWorker } = await import('tesseract.js');
  const lang = opts?.lang || 'eng';

  if (opts?.onProgress) opts.onProgress(5, 'Initializing OCR engine...');

  const worker = await createWorker(lang, 1, {
    logger: (m: any) => {
      if (opts?.onProgress && typeof m?.progress === 'number') {
        opts.onProgress(Math.round(m.progress * 100), String(m.status || 'Recognizing text...'));
      }
    }
  });

  try {
    const result = await worker.recognize(imageSource);
    return {
      text: (result?.data?.text || '').trim(),
      confidence: Math.round(result?.data?.confidence || 0)
    };
  } finally {
    await worker.terminate();
  }
}

export async function cleanOcrTextWithGemini(rawText: string): Promise<string> {
  const trimmed = rawText.trim();
  if (!trimmed) return '';
  try {
    const { generateGeminiContent } = await import('./gemini');
    const resp = await generateGeminiContent(
      `Clean and fix obvious OCR typos, broken hyphenations, and formatting in this scanned document text without inventing any facts or omitting lines. Return only the cleaned text:\n\n${trimmed}`
    );
    return resp.text ? resp.text.trim() : trimmed;
  } catch {
    return trimmed;
  }
}

// ==========================================
// 7. FULL PDF TOOLKIT (CREATE / ENCRYPT / MERGE / SPLIT / COMPRESS / UNLOCK)
// ==========================================

export interface PdfImagePageInput {
  dataUrl?: string;
  bytes?: Uint8Array;
  mime?: 'image/png' | 'image/jpeg';
  widthPx?: number;
  heightPx?: number;
}

function getPageDimensionsPts(
  pageSize: 'a4' | 'letter' | 'fit',
  imgWidth: number,
  imgHeight: number
): [number, number] {
  if (pageSize === 'a4') {
    return imgWidth > imgHeight ? [PageSizes.A4[1], PageSizes.A4[0]] : [PageSizes.A4[0], PageSizes.A4[1]];
  }
  if (pageSize === 'letter') {
    return imgWidth > imgHeight ? [PageSizes.Letter[1], PageSizes.Letter[0]] : [PageSizes.Letter[0], PageSizes.Letter[1]];
  }
  return [Math.max(100, imgWidth * 0.75), Math.max(100, imgHeight * 0.75)];
}

/**
 * Builds a multi-page PDF from scanned images using `pdf-lib` (standard) or `jsPDF` (real encryption).
 */
export async function buildPdfBytesFromImages(
  pages: PdfImagePageInput[],
  opts?: {
    pageSize?: 'a4' | 'letter' | 'fit';
    title?: string;
    userPassword?: string;
    ownerPassword?: string;
  }
): Promise<Uint8Array> {
  if (!pages || pages.length === 0) {
    throw new Error('At least one page is required to build a PDF');
  }

  const pageSize = opts?.pageSize || 'a4';
  const password = (opts?.userPassword || '').trim();

  // Branch A: Password-encrypted PDF via real jsPDF encryption
  if (password.length > 0) {
    const firstDim = getPageDimensionsPts(pageSize, pages[0].widthPx || 595, pages[0].heightPx || 842);
    const orientation = firstDim[0] > firstDim[1] ? 'landscape' : 'portrait';

    const doc = new JsPDFClass({
      orientation,
      unit: 'pt',
      format: firstDim,
      compress: true,
      encryption: {
        userPassword: password,
        ownerPassword: opts?.ownerPassword?.trim() || `${password}_owner`,
        userPermissions: ['print', 'copy']
      }
    });

    if (opts?.title) {
      doc.setProperties({ title: opts.title });
    }

    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      let bytes: Uint8Array;
      let mime: 'image/png' | 'image/jpeg';
      if (p.bytes) {
        bytes = p.bytes;
        mime = p.mime || 'image/png';
      } else if (p.dataUrl) {
        const decoded = dataUrlToBytes(p.dataUrl);
        bytes = decoded.bytes;
        mime = decoded.mime;
      } else {
        throw new Error(`Page ${i + 1} has neither bytes nor dataUrl`);
      }

      const [pw, ph] = getPageDimensionsPts(pageSize, p.widthPx || 595, p.heightPx || 842);
      if (i > 0) {
        doc.addPage([pw, ph], pw > ph ? 'landscape' : 'portrait');
      }

      const fmt = mime === 'image/png' ? 'PNG' : 'JPEG';
      const dataUri = p.dataUrl || `data:${mime};base64,${encodeUint8ArrayToBase64(bytes)}`;

      const margin = pageSize === 'fit' ? 0 : 18;
      const maxW = pw - margin * 2;
      const maxH = ph - margin * 2;
      const imgAspect = (p.widthPx || maxW) / Math.max(1, p.heightPx || maxH);
      let drawW = maxW;
      let drawH = drawW / imgAspect;
      if (drawH > maxH) {
        drawH = maxH;
        drawW = drawH * imgAspect;
      }
      const x = (pw - drawW) / 2;
      const y = (ph - drawH) / 2;

      doc.addImage(dataUri, fmt, x, y, drawW, drawH);
    }

    return new Uint8Array(doc.output('arraybuffer'));
  }

  // Branch B: High-fidelity unencrypted PDF via pdf-lib
  const pdfDoc = await PDFDocument.create();
  if (opts?.title) {
    pdfDoc.setTitle(opts.title);
  }

  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    let bytes: Uint8Array;
    let mime: 'image/png' | 'image/jpeg';
    if (p.bytes) {
      bytes = p.bytes;
      mime = p.mime || 'image/png';
    } else if (p.dataUrl) {
      const decoded = dataUrlToBytes(p.dataUrl);
      bytes = decoded.bytes;
      mime = decoded.mime;
    } else {
      throw new Error(`Page ${i + 1} has neither bytes nor dataUrl`);
    }

    const embedded = mime === 'image/png' ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
    const imgW = p.widthPx || embedded.width;
    const imgH = p.heightPx || embedded.height;
    const [pw, ph] = getPageDimensionsPts(pageSize, imgW, imgH);
    const page = pdfDoc.addPage([pw, ph]);

    const margin = pageSize === 'fit' ? 0 : 18;
    const availW = Math.max(1, pw - margin * 2);
    const availH = Math.max(1, ph - margin * 2);
    const scale = Math.min(availW / embedded.width, availH / embedded.height);
    const drawW = embedded.width * scale;
    const drawH = embedded.height * scale;

    page.drawImage(embedded, {
      x: (pw - drawW) / 2,
      y: (ph - drawH) / 2,
      width: drawW,
      height: drawH
    });
  }

  return await pdfDoc.save();
}

/**
 * Merges two or more PDF files in order into a single PDF document.
 */
export async function mergePdfBytes(pdfByteArrays: Array<Uint8Array | ArrayBuffer>): Promise<Uint8Array> {
  if (!pdfByteArrays || pdfByteArrays.length === 0) {
    throw new Error('Provide at least one PDF to merge');
  }
  const merged = await PDFDocument.create();
  for (const bytes of pdfByteArrays) {
    const src = await PDFDocument.load(bytes);
    const indices = src.getPageIndices();
    const copied = await merged.copyPages(src, indices);
    for (const page of copied) {
      merged.addPage(page);
    }
  }
  return await merged.save();
}

/**
 * Parses human-friendly 1-based page range strings like "1-3, 5, 8-9" against `totalPages`.
 */
export function parsePageRange(rangeExpr: string, totalPages: number): number[] {
  const maxP = Math.max(0, Math.floor(totalPages));
  if (maxP === 0) return [];
  const trimmed = (rangeExpr || '').trim();
  if (!trimmed) {
    return Array.from({ length: maxP }, (_, idx) => idx + 1);
  }

  const out: number[] = [];
  const seen = new Set<number>();
  const parts = trimmed.split(',').map(s => s.trim()).filter(Boolean);

  for (const part of parts) {
    const dashMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (dashMatch) {
      const a = Math.max(1, Math.min(maxP, parseInt(dashMatch[1], 10)));
      const b = Math.max(1, Math.min(maxP, parseInt(dashMatch[2], 10)));
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      for (let p = lo; p <= hi; p++) {
        if (!seen.has(p)) {
          seen.add(p);
          out.push(p);
        }
      }
      continue;
    }

    if (/^\d+$/.test(part)) {
      const p = parseInt(part, 10);
      if (p >= 1 && p <= maxP && !seen.has(p)) {
        seen.add(p);
        out.push(p);
      }
    }
  }

  return out;
}

/**
 * Extracts a subset of 1-based pages from a PDF into a new PDF.
 */
export async function splitPdfBytes(
  pdfBytes: Uint8Array | ArrayBuffer,
  oneBasedPages: number[]
): Promise<Uint8Array> {
  const src = await PDFDocument.load(pdfBytes);
  const total = src.getPageCount();
  const validIndices = oneBasedPages
    .map(p => Math.floor(p) - 1)
    .filter(idx => idx >= 0 && idx < total);

  if (validIndices.length === 0) {
    throw new Error('No valid pages selected to extract');
  }

  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(src, validIndices);
  for (const page of copied) {
    outDoc.addPage(page);
  }
  return await outDoc.save();
}

/**
 * Renders PDF pages into Data URL images via pdfjs-dist (supports authorized password entry).
 */
export async function pdfToImageDataUrls(
  pdfBytes: ArrayBuffer | Uint8Array,
  opts?: { scale?: number; maxPages?: number; password?: string; jpegQuality?: number }
): Promise<Array<{ pageNumber: number; dataUrl: string; width: number; height: number }>> {
  const loadingTask = pdfjsLib.getDocument({
    data: pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes),
    password: opts?.password
  });
  const pdfDoc = await loadingTask.promise;
  const total = opts?.maxPages ? Math.min(pdfDoc.numPages, opts.maxPages) : pdfDoc.numPages;
  const scale = opts?.scale ?? 1.5;
  const jpegQuality = opts?.jpegQuality ?? 0.88;

  const pages: Array<{ pageNumber: number; dataUrl: string; width: number; height: number }> = [];

  for (let i = 1; i <= total; i++) {
    const page = await pdfDoc.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');

    // @ts-ignore pdfjs render parameters accept canvasContext & viewport
    await page.render({ canvasContext: ctx, viewport }).promise;
    pages.push({
      pageNumber: i,
      dataUrl: canvas.toDataURL('image/jpeg', jpegQuality),
      width: canvas.width,
      height: canvas.height
    });
  }

  return pages;
}

/**
 * Compresses an existing PDF by rendering pages at tuned resolution/quality and rebuilding PDF.
 */
export async function compressPdfFile(
  pdfBytes: ArrayBuffer,
  level: 'low' | 'medium' | 'high',
  onProgress?: (pct: number) => void
): Promise<{
  bytes: Uint8Array;
  originalSize: number;
  compressedSize: number;
  savingsPercent: number;
  totalPages: number;
}> {
  const originalSize = pdfBytes.byteLength;
  const settings =
    level === 'low'
      ? { scale: 1.5, jpegQuality: 0.85 }
      : level === 'medium'
      ? { scale: 1.15, jpegQuality: 0.65 }
      : { scale: 0.85, jpegQuality: 0.45 };

  if (onProgress) onProgress(15);
  const rendered = await pdfToImageDataUrls(pdfBytes, {
    scale: settings.scale,
    jpegQuality: settings.jpegQuality
  });
  if (onProgress) onProgress(75);

  const bytes = await buildPdfBytesFromImages(
    rendered.map(r => ({
      dataUrl: r.dataUrl,
      widthPx: r.width,
      heightPx: r.height
    })),
    { pageSize: 'fit' }
  );
  if (onProgress) onProgress(100);

  const compressedSize = bytes.byteLength;
  const savingsPercent =
    originalSize > 0 ? Math.max(0, Math.round(((originalSize - compressedSize) / originalSize) * 100)) : 0;

  return {
    bytes,
    originalSize,
    compressedSize,
    savingsPercent,
    totalPages: rendered.length
  };
}

/**
 * Exports an unencrypted copy of a password-protected PDF AFTER verifying the user-provided passcode.
 */
export async function unlockPdfWithPassword(
  pdfBytes: ArrayBuffer,
  password: string
): Promise<{ bytes: Uint8Array; totalPages: number }> {
  if (!password || !password.trim()) {
    throw new Error('Authorized passcode is required to unlock this PDF');
  }
  const rendered = await pdfToImageDataUrls(pdfBytes, {
    scale: 1.6,
    jpegQuality: 0.92,
    password: password.trim()
  });
  const bytes = await buildPdfBytesFromImages(
    rendered.map(r => ({
      dataUrl: r.dataUrl,
      widthPx: r.width,
      heightPx: r.height
    })),
    { pageSize: 'fit' }
  );
  return { bytes, totalPages: rendered.length };
}
