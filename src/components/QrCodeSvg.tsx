import React, { useMemo } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  className?: string;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({ value, size = 180, className = '' }) => {
  const { modules, moduleCount } = useMemo(() => {
    try {
      const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
      const count = qr.modules.size;
      const data = qr.modules.data;
      let pathD = '';
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (data[r * count + c]) {
            pathD += `M${c},${r}h1v1h-1z`;
          }
        }
      }
      return { modules: pathD, moduleCount: count };
    } catch {
      return { modules: '', moduleCount: 21 };
    }
  }, [value]);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${moduleCount} ${moduleCount}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`QR Code for ${value}`}
      className={className}
    >
      <rect width={moduleCount} height={moduleCount} fill="#FFFFFF" />
      <path d={modules} fill="#0F294A" />
    </svg>
  );
};
