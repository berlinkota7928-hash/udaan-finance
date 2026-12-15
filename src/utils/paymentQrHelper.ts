import { formatINR } from './formatters';

export function buildUdaanQrCells(seedText: string): boolean[] {
  const cells: boolean[] = [];
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const inTopLeft = r < 3 && c < 3;
      const inTopRight = r < 3 && c > 5;
      const inBottomLeft = r > 5 && c < 3;
      if (inTopLeft || inTopRight || inBottomLeft) {
        const isBorder =
          (inTopLeft && (r === 0 || r === 2 || c === 0 || c === 2 || (r === 1 && c === 1))) ||
          (inTopRight && (r === 0 || r === 2 || c === 6 || c === 8 || (r === 1 && c === 7))) ||
          (inBottomLeft && (r === 6 || r === 8 || c === 0 || c === 2 || (r === 7 && c === 1)));
        cells.push(isBorder);
      } else {
        const bit = ((hash >>> ((r * 9 + c) % 24)) ^ (r * 7 + c * 11)) & 1;
        cells.push(bit === 1);
      }
    }
  }
  return cells;
}

export function downloadUdaanQrPng(params: {
  feeAmount: number;
  companyUpiId: string;
  companyUpiName: string;
  referenceId: string;
  customQrImage?: string;
}): boolean {
  try {
    const link = document.createElement('a');
    if (params.customQrImage) {
      link.href = params.customQrImage;
      link.download = `Udaan-Card-Delivery-QR-${params.feeAmount}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      return true;
    }

    const upiUri = `upi://pay?pa=${params.companyUpiId}&pn=${params.companyUpiName}&am=${params.feeAmount}&cu=INR`;
    const qrCells = buildUdaanQrCells(upiUri);
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 560;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(params.companyUpiName.slice(0, 34), 240, 42);
    ctx.fillStyle = '#3f6212';
    ctx.font = 'bold 18px monospace';
    ctx.fillText(`Pay ${formatINR(params.feeAmount)} · ${params.companyUpiId}`, 240, 74);

    const gridX = 75;
    const gridY = 98;
    const cellSize = Math.floor(330 / 9);
    qrCells.forEach((on, i) => {
      if (!on) return;
      const x = gridX + (i % 9) * cellSize;
      const y = gridY + Math.floor(i / 9) * cellSize;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x + 2, y + 2, cellSize - 4, cellSize - 4);
    });

    ctx.fillStyle = '#475569';
    ctx.font = '14px sans-serif';
    ctx.fillText(`Order Ref: ${params.referenceId} · Udaan Finance QR`, 240, 495);
    link.href = canvas.toDataURL('image/png');
    link.download = `Udaan-Card-Delivery-QR-${params.feeAmount}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    return true;
  } catch {
    return false;
  }
}

export function compressPaymentScreenshot(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      if (!file.type.startsWith('image/')) {
        resolve(result);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxDim = 900;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => resolve(result);
      img.src = result;
    };
    reader.onerror = () => reject(new Error('Failed to read payment screenshot'));
    reader.readAsDataURL(file);
  });
}
