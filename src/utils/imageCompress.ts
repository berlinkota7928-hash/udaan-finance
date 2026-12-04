/**
 * Memory-safe client-side image compression for Android / low-RAM browsers.
 * Uses object URLs + bounded canvas downscaling so 8–16 MB phone camera photos
 * never allocate giant multi-MB base64 strings or crash mobile Chrome tabs.
 */
export interface CompressedImageResult {
  dataUrl: string;
  approxBytes: number;
  width: number;
  height: number;
}

export async function compressImageFileToDataUrl(
  file: File,
  options?: { maxDimension?: number; quality?: number }
): Promise<CompressedImageResult> {
  const maxDim = options?.maxDimension ?? 720;
  const quality = options?.quality ?? 0.72;

  if (!file.type.startsWith('image/')) {
    throw new Error('Selected file is not a supported image.');
  }

  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unable to decode selected image.'));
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

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas context unavailable.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Release decoded image bitmap promptly on mobile GPUs
    img.onload = null;
    img.onerror = null;
    img.src = '';

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    // Zero out canvas backing buffer immediately to free native RAM
    canvas.width = 0;
    canvas.height = 0;

    const approxBytes = Math.max(1024, Math.round((dataUrl.length * 3) / 4));
    return { dataUrl, approxBytes, width: targetW, height: targetH };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface DocumentPreviewResult {
  fileDataUrl?: string;
  mimeType?: string;
  skippedReason?: string;
}

/**
 * Converts an uploaded KYC document (Aadhaar, PAN, Selfie, Salary Slip, Bank PDF)
 * into a compact, admin-viewable DataURL without exceeding mobile RAM or sync limits.
 */
export async function prepareDocumentPreviewDataUrl(
  file: File,
  options?: { maxDimension?: number; quality?: number; maxPdfBytes?: number }
): Promise<DocumentPreviewResult> {
  const mime = (file.type || '').toLowerCase();
  const isImage =
    mime.startsWith('image/') ||
    /\.(jpg|jpeg|png|webp|heic|heif|bmp)$/i.test(file.name);

  if (isImage) {
    try {
      const compressed = await compressImageFileToDataUrl(file, {
        maxDimension: options?.maxDimension ?? 1080,
        quality: options?.quality ?? 0.72,
      });
      if (compressed.dataUrl.length <= 410_000) {
        return { fileDataUrl: compressed.dataUrl, mimeType: 'image/jpeg' };
      }
      const medium = await compressImageFileToDataUrl(file, {
        maxDimension: 840,
        quality: 0.62,
      });
      if (medium.dataUrl.length <= 410_000) {
        return { fileDataUrl: medium.dataUrl, mimeType: 'image/jpeg' };
      }
      const compact = await compressImageFileToDataUrl(file, {
        maxDimension: 660,
        quality: 0.54,
      });
      return {
        fileDataUrl: compact.dataUrl.length <= 430_000 ? compact.dataUrl : undefined,
        mimeType: 'image/jpeg',
      };
    } catch {
      return { mimeType: mime || 'image/jpeg', skippedReason: 'Image preview compression skipped' };
    }
  }

  const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(file.name);
  const maxPdf = options?.maxPdfBytes ?? 520 * 1024;
  if (isPdf) {
    if (file.size > maxPdf) {
      return {
        mimeType: 'application/pdf',
        skippedReason: `PDF (${Math.round(file.size / 1024)} KB) stored with metadata; preview enabled for PDFs under 520 KB.`,
      };
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read PDF'));
        reader.readAsDataURL(file);
      });
      if (dataUrl.startsWith('data:') && dataUrl.length <= 740_000) {
        return { fileDataUrl: dataUrl, mimeType: 'application/pdf' };
      }
    } catch {
      return { mimeType: 'application/pdf' };
    }
  }

  return { mimeType: mime || undefined };
}

