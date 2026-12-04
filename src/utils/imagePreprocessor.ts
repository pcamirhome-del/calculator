export interface NormalizedCropRect {
  x: number; // 0..1
  y: number; // 0..1
  width: number; // 0..1
  height: number; // 0..1
}

export interface PreprocessResult {
  canvas: HTMLCanvasElement;
  previewDataUrl: string;
  width: number;
  height: number;
  otsuThreshold: number;
  invertedPolarity: boolean;
}

/**
 * Computes Otsu's optimal binarization threshold from a 256-bin grayscale array.
 */
function computeOtsuThreshold(gray: Uint8Array): number {
  const hist = new Uint32Array(256);
  const total = gray.length;
  for (let i = 0; i < total; i++) {
    hist[gray[i]]++;
  }

  let sumAll = 0;
  for (let t = 0; t < 256; t++) {
    sumAll += t * hist[t];
  }

  let sumBg = 0;
  let weightBg = 0;
  let maxVariance = -1;
  let bestThreshold = 128;

  for (let t = 0; t < 256; t++) {
    weightBg += hist[t];
    if (weightBg === 0) continue;
    const weightFg = total - weightBg;
    if (weightFg === 0) break;

    sumBg += t * hist[t];
    const meanBg = sumBg / weightBg;
    const meanFg = (sumAll - sumBg) / weightFg;
    const diff = meanBg - meanFg;
    const betweenVar = weightBg * weightFg * diff * diff;

    if (betweenVar > maxVariance) {
      maxVariance = betweenVar;
      bestThreshold = t;
    }
  }

  return bestThreshold;
}

/**
 * Fast O(W*H) integral image (Summed Area Table) shadow removal & local illumination normalization.
 * Eliminates uneven lighting/shadows on paper photos before Otsu thresholding.
 */
function removeShadowsAndStretch(gray: Uint8Array, width: number, height: number): Uint8Array {
  const integral = new Float64Array((width + 1) * (height + 1));
  const stride = width + 1;

  for (let y = 1; y <= height; y++) {
    let rowSum = 0;
    const srcRow = (y - 1) * width;
    const dstRow = y * stride;
    const prevRow = (y - 1) * stride;
    for (let x = 1; x <= width; x++) {
      rowSum += gray[srcRow + (x - 1)];
      integral[dstRow + x] = integral[prevRow + x] + rowSum;
    }
  }

  const radius = Math.max(18, Math.round(Math.min(width, height) / 6));
  const normalized = new Float32Array(width * height);
  let minVal = 255;
  let maxVal = 0;

  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height - 1, y + radius);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);

      const sum =
        integral[(y1 + 1) * stride + (x1 + 1)] -
        integral[y0 * stride + (x1 + 1)] -
        integral[(y1 + 1) * stride + x0] +
        integral[y0 * stride + x0];

      const localMean = sum / area;
      const px = gray[y * width + x];
      // Normalize pixel relative to local background illumination
      const val = localMean > 1 ? Math.min(255, (px / localMean) * 215) : px;
      const idx = y * width + x;
      normalized[idx] = val;
      if (val < minVal) minVal = val;
      if (val > maxVal) maxVal = val;
    }
  }

  // Percentile-safe contrast stretch to [0..255]
  const out = new Uint8Array(width * height);
  const span = Math.max(1, maxVal - minVal);
  for (let i = 0; i < normalized.length; i++) {
    out[i] = Math.max(0, Math.min(255, Math.round(((normalized[i] - minVal) / span) * 255)));
  }
  return out;
}

/**
 * Extracts a cropped region from a video frame or image, upscales to optimal OCR DPI,
 * converts to luminance grayscale, removes paper shadows, stretches contrast, and
 * binarizes using Otsu's threshold with a clean white quiet-zone border.
 */
export function preprocessMathImage(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  crop: NormalizedCropRect,
): PreprocessResult {
  const srcW =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
      ? source.naturalWidth
      : source.width;
  const srcH =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
      ? source.naturalHeight
      : source.height;

  const sx = Math.max(0, Math.round(crop.x * srcW));
  const sy = Math.max(0, Math.round(crop.y * srcH));
  const sw = Math.max(16, Math.min(srcW - sx, Math.round(crop.width * srcW)));
  const sh = Math.max(16, Math.min(srcH - sy, Math.round(crop.height * srcH)));

  // Auto-scale small crops up to optimal ~300 DPI equivalent (min 900px width or 220px height, max 1600px)
  const targetScale = Math.max(1, Math.min(4, Math.max(900 / sw, 220 / sh)));
  const innerW = Math.min(1600, Math.round(sw * targetScale));
  const innerH = Math.min(1200, Math.round(sh * targetScale));
  const padding = 28; // White quiet zone for Tesseract LSTM accuracy

  const canvas = document.createElement('canvas');
  canvas.width = innerW + padding * 2;
  canvas.height = innerH + padding * 2;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('2D Canvas context unavailable');
  }

  // Fill pure white quiet border
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // High-quality resampled draw of cropped math region
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, sw, sh, padding, padding, innerW, innerH);

  // Read inner cropped pixels for grayscale + shadow removal + Otsu
  const imgData = ctx.getImageData(padding, padding, innerW, innerH);
  const rgba = imgData.data;
  const pixelCount = innerW * innerH;
  const gray = new Uint8Array(pixelCount);

  // Step 1: Luminance Grayscale (0.299R + 0.587G + 0.114B)
  for (let i = 0; i < pixelCount; i++) {
    const p = i * 4;
    gray[i] = Math.round(0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]);
  }

  // Step 2: Shadow removal & adaptive contrast stretch
  const stretched = removeShadowsAndStretch(gray, innerW, innerH);

  // Step 3: Otsu's Thresholding
  const threshold = computeOtsuThreshold(stretched);

  // Detect dark-background scans (e.g. white text on dark screen) and ensure black ink on white paper
  let darkCount = 0;
  for (let i = 0; i < pixelCount; i++) {
    if (stretched[i] < threshold) darkCount++;
  }
  const invertedPolarity = darkCount > pixelCount * 0.58;

  for (let i = 0; i < pixelCount; i++) {
    const isDark = stretched[i] < threshold;
    const ink = invertedPolarity ? !isDark : isDark;
    const v = ink ? 0 : 255;
    const p = i * 4;
    rgba[p] = v;
    rgba[p + 1] = v;
    rgba[p + 2] = v;
    rgba[p + 3] = 255;
  }

  ctx.putImageData(imgData, padding, padding);

  return {
    canvas,
    previewDataUrl: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
    otsuThreshold: threshold,
    invertedPolarity,
  };
}
