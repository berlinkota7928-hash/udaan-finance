/**
 * Memory-safe client-side image compression for Android PWA (WebAPK) & low-RAM browsers.
 * Uses hardware-accelerated `createImageBitmap` native subsampling (when supported) so
 * 12MP–50MP Android photos decode directly at thumbnail/document resolution (~1–2 MB RAM
 * instead of 192 MB RGBA bitmaps), plus explicit memory-guard flags to pause heavy background
 * state syncs while Chrome returns from the Android file/photo picker.
 */
export interface CompressedImageResult {
  dataUrl: string;
  approxBytes: number;
  width: number;
  height: number;
}

let uploadGuardActive = false;
let uploadGuardTimer: number | null = null;

export function setUploadMemoryGuard(active: boolean): void {
  uploadGuardActive = active;
  if (typeof window === 'undefined') return;
  if (uploadGuardTimer !== null) {
    window.clearTimeout(uploadGuardTimer);
    uploadGuardTimer = null;
  }
  if (active) {
    // Auto-clear safety net after 25s so sync never stays paused on unexpected errors
    uploadGuardTimer = window.setTimeout(() => {
      uploadGuardActive = false;
      uploadGuardTimer = null;
    }, 25000);
  }
}

export function isUploadMemoryGuardActive(): boolean {
  return uploadGuardActive;
}

async function decodeWithCreateImageBitmap(
  file: File,
  maxDim: number,
  quality: number
): Promise<CompressedImageResult | null> {
  if (typeof createImageBitmap !== 'function') return null;
  let bitmap: ImageBitmap | null = null;
  let canvas: HTMLCanvasElement | null = null;

  try {
    // Pass resizeWidth hint so Chromium Skia decodes directly downscaled in native C++ memory
    try {
      bitmap = await createImageBitmap(file, {
        resizeWidth: maxDim,
        resizeQuality: 'medium',
      });
    } catch {
      bitmap = await createImageBitmap(file);
    }

    const naturalW = bitmap.width || maxDim;
    const naturalH = bitmap.height || maxDim;
    const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);

    bitmap.close();
    bitmap = null;

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const approxBytes = Math.max(1024, Math.round((dataUrl.length * 3) / 4));
    return { dataUrl, approxBytes, width: targetW, height: targetH };
  } catch {
    return null;
  } finally {
    if (bitmap) {
      try {
        bitmap.close();
      } catch {
        // ignore close error
      }
    }
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

export async function compressImageFileToDataUrl(
  file: File,
  options?: { maxDimension?: number; quality?: number }
): Promise<CompressedImageResult> {
  const maxDim = options?.maxDimension ?? 760;
  const quality = options?.quality ?? 0.68;

  if (!file.type.startsWith('image/') && !/\.(jpg|jpeg|png|webp|heic|heif|bmp)$/i.test(file.name)) {
    throw new Error('Selected file is not a supported image.');
  }

  setUploadMemoryGuard(true);
  try {
    // 1. Primary path: Native Chromium ImageBitmap downscaled decode (prevents WebAPK OOM crashes)
    const fastBitmapResult = await decodeWithCreateImageBitmap(file, maxDim, quality);
    if (fastBitmapResult && fastBitmapResult.dataUrl.startsWith('data:image/')) {
      return fastBitmapResult;
    }

    // 2. Fallback path: ObjectURL -> Image -> Canvas
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        const timeout = window.setTimeout(() => {
          el.onload = null;
          el.onerror = null;
          reject(new Error('Image decoding timed out on device memory.'));
        }, 15000);
        el.onload = () => {
          window.clearTimeout(timeout);
          resolve(el);
        };
        el.onerror = () => {
          window.clearTimeout(timeout);
          reject(new Error('Unable to decode selected image.'));
        };
        el.src = objectUrl;
      });

      const naturalW = img.naturalWidth || img.width || maxDim;
      const naturalH = img.naturalHeight || img.height || maxDim;
      const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
      const targetW = Math.max(1, Math.round(naturalW * scale));
      const targetH = Math.max(1, Math.round(naturalH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;

      let dataUrl = '';
      try {
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Canvas context unavailable.');
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        img.onload = null;
        img.onerror = null;
        img.src = '';

        dataUrl = canvas.toDataURL('image/jpeg', quality);
      } finally {
        img.onload = null;
        img.onerror = null;
        img.src = '';
        canvas.width = 0;
        canvas.height = 0;
      }

      const approxBytes = Math.max(1024, Math.round((dataUrl.length * 3) / 4));
      return { dataUrl, approxBytes, width: targetW, height: targetH };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } finally {
    setUploadMemoryGuard(false);
  }
}

export interface DocumentPreviewResult {
  fileDataUrl?: string;
  mimeType?: string;
  skippedReason?: string;
}

/**
 * Converts an uploaded KYC document (Aadhaar, PAN, Selfie, Salary Slip, Bank PDF)
 * into a compact, admin-viewable DataURL without exceeding mobile PWA RAM or sync limits.
 */
export async function prepareDocumentPreviewDataUrl(
  file: File,
  options?: { maxDimension?: number; quality?: number; maxPdfBytes?: number }
): Promise<DocumentPreviewResult> {
  const mime = (file.type || '').toLowerCase();
  const isImage =
    mime.startsWith('image/') ||
    /\.(jpg|jpeg|png|webp|heic|heif|bmp)$/i.test(file.name);

  setUploadMemoryGuard(true);
  try {
    if (isImage) {
      try {
        const compressed = await compressImageFileToDataUrl(file, {
          maxDimension: options?.maxDimension ?? 760,
          quality: options?.quality ?? 0.68,
        });
        if (compressed.dataUrl.length <= 360_000) {
          return { fileDataUrl: compressed.dataUrl, mimeType: 'image/jpeg' };
        }
        const medium = await compressImageFileToDataUrl(file, {
          maxDimension: 620,
          quality: 0.56,
        });
        if (medium.dataUrl.length <= 380_000) {
          return { fileDataUrl: medium.dataUrl, mimeType: 'image/jpeg' };
        }
        const compact = await compressImageFileToDataUrl(file, {
          maxDimension: 480,
          quality: 0.48,
        });
        return {
          fileDataUrl: compact.dataUrl.length <= 435_000 ? compact.dataUrl : undefined,
          mimeType: 'image/jpeg',
          ...(compact.dataUrl.length > 435_000
            ? {
                skippedReason:
                  'Image file size still large after compression; please upload a clearer cropped screenshot.',
              }
            : {}),
        };
      } catch {
        return {
          mimeType: mime || 'image/jpeg',
          skippedReason:
            'Phone memory/format limit: कृपया Gallery से छोटा photo ya screenshot चुनें।',
        };
      }
    }

    const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(file.name);
    // Keep raw PDF size <= 330 KB so base64 (~440k chars) fits reliably in Firestore (450k) & localStorage
    const maxPdf = options?.maxPdfBytes ?? 330 * 1024;
    if (isPdf) {
      if (file.size > maxPdf) {
        return {
          mimeType: 'application/pdf',
          skippedReason: `PDF (${Math.round(file.size / 1024)} KB) दर्ज हो गई है। Admin में तुरंत फ़ोटो देखने के लिए 330 KB से छोटा PDF या बैंक पासबुक/स्टेटमेंट का Screenshot/Photo अपलोड करें।`,
        };
      }
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read PDF'));
          reader.readAsDataURL(file);
        });
        if (dataUrl.startsWith('data:') && dataUrl.length <= 445_000) {
          return { fileDataUrl: dataUrl, mimeType: 'application/pdf' };
        }
        return {
          mimeType: 'application/pdf',
          skippedReason: 'PDF size 445 KB preview सीमा से अधिक है; पासबुक/स्टेटमेंट की फ़ोटो भी अपलोड कर सकते हैं।',
        };
      } catch {
        return {
          mimeType: 'application/pdf',
          skippedReason:
            'Could not read PDF bytes on device; please try choosing the PDF or page photo again.',
        };
      }
    }

    return { mimeType: mime || undefined };
  } finally {
    setUploadMemoryGuard(false);
  }
}
