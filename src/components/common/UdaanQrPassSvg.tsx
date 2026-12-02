import React, { useId, useMemo } from 'react';
import QRCode from 'qrcode';

interface UdaanQrPassSvgProps {
  /** Exact URL or text payload encoded into the ISO-18004 Level-H QR code */
  value: string;
  /** Rendered pixel width & height of the square SVG */
  size?: number;
  /** Show the official Udaan U + Golden Bird emblem in the center of the QR code */
  showLogo?: boolean;
  /** Optional dark module color (high contrast dark navy recommended) */
  fgColor?: string;
  /** Optional background color (pure white recommended for maximum camera readability) */
  bgColor?: string;
  className?: string;
  ariaLabel?: string;
}

/**
 * Generates an ISO-18004 Error Correction Level 'H' (30% recovery) QR matrix
 * with a clean center cutout for the Udaan Finance emblem so every phone camera
 * and UPI/QR scanner reads the unique borrower or sanction verification payload reliably.
 */
export const UdaanQrPassSvg: React.FC<UdaanQrPassSvgProps> = ({
  value,
  size = 180,
  showLogo = true,
  fgColor = '#0B1736',
  bgColor = '#FFFFFF',
  className = '',
  ariaLabel = 'Udaan Finance Verified QR Code',
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const qrMatrix = useMemo(() => {
    const safeVal = (value || 'https://www.udaanloan.in').trim();
    const generated = QRCode.create(safeVal, { errorCorrectionLevel: 'H' });
    const count = generated.modules.size;
    const data = generated.modules.data;
    const quiet = 3;
    const total = count + quiet * 2;

    // Keep center logo clear zone <= ~21% of data width (well under 30% ECC-H threshold)
    // and safely inside finder patterns (which occupy 7 modules on corners).
    const centerRadius = showLogo ? Math.max(3, Math.floor(count * 0.125)) : 0;
    const mid = (count - 1) / 2;

    const pathSegments: string[] = [];
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (!data[r * count + c]) continue;
        if (
          showLogo &&
          Math.abs(r - mid) <= centerRadius &&
          Math.abs(c - mid) <= centerRadius
        ) {
          continue;
        }
        const x = c + quiet;
        const y = r + quiet;
        pathSegments.push(`M${x},${y}h1v1h-1z`);
      }
    }

    const logoBoxSize = showLogo ? (centerRadius * 2 + 1) : 0;
    const logoBoxOrigin = showLogo ? quiet + Math.floor(count / 2) - centerRadius : 0;

    return {
      total,
      pathD: pathSegments.join(''),
      logoBoxSize,
      logoBoxOrigin,
    };
  }, [value, showLogo]);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${qrMatrix.total} ${qrMatrix.total}`}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={ariaLabel}
      shapeRendering="crispEdges"
      className={className}
    >
      <defs>
        <linearGradient id={`qr-stem-${uid}`} x1="16" y1="22" x2="48" y2="76" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#BFDBFE" />
        </linearGradient>
        <linearGradient id={`qr-gold-${uid}`} x1="14" y1="76" x2="74" y2="6" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F59E0B" />
          <stop offset="50%" stopColor="#FBBF24" />
          <stop offset="100%" stopColor="#FDE047" />
        </linearGradient>
      </defs>

      {/* Pure White Quiet Zone & Backing */}
      <rect x="0" y="0" width={qrMatrix.total} height={qrMatrix.total} fill={bgColor} />

      {/* Crisp Dark Navy QR Modules */}
      <path d={qrMatrix.pathD} fill={fgColor} />

      {/* Centered Udaan Finance Official Emblem */}
      {showLogo && qrMatrix.logoBoxSize > 0 && (
        <g
          transform={`translate(${qrMatrix.logoBoxOrigin}, ${qrMatrix.logoBoxOrigin})`}
          shapeRendering="geometricPrecision"
        >
          {/* White Cushion Halo around center badge */}
          <rect
            x={-0.35}
            y={-0.35}
            width={qrMatrix.logoBoxSize + 0.7}
            height={qrMatrix.logoBoxSize + 0.7}
            rx={qrMatrix.logoBoxSize * 0.24}
            fill={bgColor}
          />
          {/* Navy Rounded Shield */}
          <rect
            x={0.2}
            y={0.2}
            width={qrMatrix.logoBoxSize - 0.4}
            height={qrMatrix.logoBoxSize - 0.4}
            rx={qrMatrix.logoBoxSize * 0.22}
            fill="#0B1736"
            stroke="#FBBF24"
            strokeWidth={Math.max(0.28, qrMatrix.logoBoxSize * 0.04)}
          />
          {/* Scaled Udaan Bird + U Emblem */}
          <g
            transform={`translate(${qrMatrix.logoBoxSize * 0.14}, ${qrMatrix.logoBoxSize * 0.14}) scale(${
              (qrMatrix.logoBoxSize * 0.72) / 88
            })`}
          >
            <path
              d="M21 24H37.5L31.2 57.5C29.6 66.2 33.4 71.5 42.2 71.5C45.6 71.5 49.2 70.6 52.2 68.8C47.5 74.6 40.2 78.2 31.8 78.2C20.2 78.2 14.5 70.2 16.9 57.2L21 24Z"
              fill={`url(#qr-stem-${uid})`}
            />
            <path
              d="M12.5 55.8C13.6 71.2 26.2 79.4 40.8 74.6C53.6 70.4 62.6 54.4 67.8 33.4L62.6 31.4C56.2 50.8 47.6 63.2 36.8 66.2C26.4 69.0 17.4 64.6 12.5 55.8Z"
              fill={`url(#qr-gold-${uid})`}
            />
            <path
              d="M44.2 29.5C50.4 25.0 54.8 22.2 57.4 19.8C52.6 14.8 46.8 9.2 41.6 4.8C46.8 6.8 52.8 11.4 56.6 15.2C54.6 11.8 52.4 8.8 49.8 6.2C54.4 8.6 58.8 12.2 61.8 15.6C63.6 14.2 65.8 13.6 68.0 14.2C69.8 14.7 71.2 15.8 74.6 16.0C71.8 17.4 70.0 18.2 69.4 19.6C68.4 22.2 66.0 24.4 62.2 25.8C57.0 27.6 50.8 28.4 44.2 29.5Z"
              fill={`url(#qr-gold-${uid})`}
            />
          </g>
        </g>
      )}
    </svg>
  );
};

export async function downloadBorrowerQrPassPng(params: {
  borrowerName: string;
  clientId: string;
  maskedPhone: string;
  qrToken: string;
  qrVerifyUrl: string;
  preApprovedLimitText: string;
  rmCode: string;
  loanAccountId?: string | null;
}): Promise<void> {
  const {
    borrowerName,
    clientId,
    maskedPhone,
    qrToken,
    qrVerifyUrl,
    preApprovedLimitText,
    rmCode,
    loanAccountId,
  } = params;

  const width = 960;
  const height = 1240;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, '#07142B');
  bgGrad.addColorStop(0.55, '#0F172A');
  bgGrad.addColorStop(1, '#1E293B');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle golden top bar
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(0, 0, width, 14);

  // Inner Card Frame
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(36, 44, width - 72, height - 88, 36);
  ctx.stroke();

  // Header Brand & Badge
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('UDAAN FINANCE', 82, 122);

  ctx.fillStyle = '#FBBF24';
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('VERIFIED DIGITAL BORROWER PASS', 82, 156);

  // Verified Pill
  ctx.fillStyle = '#065F46';
  ctx.beginPath();
  ctx.roundRect(width - 270, 92, 190, 44, 10);
  ctx.fill();
  ctx.fillStyle = '#A7F3D0';
  ctx.font = 'bold 18px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('ACTIVE · DSA UF-901', width - 175, 120);

  // Borrower Details
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 42px system-ui, -apple-system, sans-serif';
  ctx.fillText(borrowerName.toUpperCase(), width / 2, 236);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 22px monospace';
  ctx.fillText(`${clientId}  ·  ${maskedPhone}`, width / 2, 276);

  ctx.fillStyle = '#FBBF24';
  ctx.font = 'bold 22px monospace';
  ctx.fillText(
    `QR SEAL: ${qrToken}${loanAccountId ? `  ·  A/C ${loanAccountId}` : ''}`,
    width / 2,
    314
  );

  // White QR Card Box
  const qrCardSize = 540;
  const qrCardX = (width - qrCardSize) / 2;
  const qrCardY = 356;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(qrCardX, qrCardY, qrCardSize, qrCardSize, 28);
  ctx.fill();
  ctx.strokeStyle = '#FBBF24';
  ctx.lineWidth = 5;
  ctx.stroke();

  // Render Level-H QR onto Canvas directly
  const qr = QRCode.create(qrVerifyUrl, { errorCorrectionLevel: 'H' });
  const count = qr.modules.size;
  const modData = qr.modules.data;
  const qrInner = 456;
  const cell = qrInner / count;
  const startX = qrCardX + (qrCardSize - qrInner) / 2;
  const startY = qrCardY + (qrCardSize - qrInner) / 2;
  const centerRadius = Math.max(3, Math.floor(count * 0.125));
  const mid = (count - 1) / 2;

  ctx.fillStyle = '#0B1736';
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (!modData[r * count + c]) continue;
      if (Math.abs(r - mid) <= centerRadius && Math.abs(c - mid) <= centerRadius) continue;
      ctx.fillRect(
        startX + c * cell,
        startY + r * cell,
        Math.ceil(cell),
        Math.ceil(cell)
      );
    }
  }

  // Center White Shield + Udaan Navy Emblem
  const badgeGrid = centerRadius * 2 + 1;
  const badgePx = badgeGrid * cell;
  const badgeX = startX + (Math.floor(count / 2) - centerRadius) * cell;
  const badgeY = startY + (Math.floor(count / 2) - centerRadius) * cell;

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(badgeX - 6, badgeY - 6, badgePx + 12, badgePx + 12, 18);
  ctx.fill();

  ctx.fillStyle = '#0B1736';
  ctx.beginPath();
  ctx.roundRect(badgeX + 2, badgeY + 2, badgePx - 4, badgePx - 4, 16);
  ctx.fill();
  ctx.strokeStyle = '#FBBF24';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Draw Udaan Emblem Paths scaled into center badge
  ctx.save();
  ctx.translate(badgeX + badgePx * 0.14, badgeY + badgePx * 0.14);
  const scale = (badgePx * 0.72) / 88;
  ctx.scale(scale, scale);

  ctx.fillStyle = '#F8FAFC';
  ctx.fill(
    new Path2D(
      'M21 24H37.5L31.2 57.5C29.6 66.2 33.4 71.5 42.2 71.5C45.6 71.5 49.2 70.6 52.2 68.8C47.5 74.6 40.2 78.2 31.8 78.2C20.2 78.2 14.5 70.2 16.9 57.2L21 24Z'
    )
  );
  ctx.fillStyle = '#FBBF24';
  ctx.fill(
    new Path2D(
      'M12.5 55.8C13.6 71.2 26.2 79.4 40.8 74.6C53.6 70.4 62.6 54.4 67.8 33.4L62.6 31.4C56.2 50.8 47.6 63.2 36.8 66.2C26.4 69.0 17.4 64.6 12.5 55.8Z'
    )
  );
  ctx.fill(
    new Path2D(
      'M44.2 29.5C50.4 25.0 54.8 22.2 57.4 19.8C52.6 14.8 46.8 9.2 41.6 4.8C46.8 6.8 52.8 11.4 56.6 15.2C54.6 11.8 52.4 8.8 49.8 6.2C54.4 8.6 58.8 12.2 61.8 15.6C63.6 14.2 65.8 13.6 68.0 14.2C69.8 14.7 71.2 15.8 74.6 16.0C71.8 17.4 70.0 18.2 69.4 19.6C68.4 22.2 66.0 24.4 62.2 25.8C57.0 27.6 50.8 28.4 44.2 29.5Z'
    )
  );
  ctx.restore();

  // Eligibility Strip
  ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.beginPath();
  ctx.roundRect(82, 938, width - 164, 126, 20);
  ctx.fill();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.3)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#94A3B8';
  ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('PRE-APPROVED ELIGIBILITY LIMIT', 114, 982);
  ctx.fillStyle = '#FBBF24';
  ctx.font = '800 36px monospace';
  ctx.fillText(preApprovedLimitText, 114, 1030);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#94A3B8';
  ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('ASSIGNED DESK RM', width - 114, 982);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 28px monospace';
  ctx.fillText(rmCode, width - 114, 1028);

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('Scan with any mobile camera to verify borrower & loan authenticity live', width / 2, 1122);
  ctx.fillStyle = '#64748B';
  ctx.font = '600 16px monospace';
  ctx.fillText('Udaan Finance Private Limited · CIN U65999MH2024PTC418902', width / 2, 1158);

  const link = document.createElement('a');
  link.download = `Udaan-QR-Pass-${qrToken}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
