import QR from 'qrcode';
export function QrCode({ url, label }: { url: string; label: string }) {
  const qr = QR.create(url, { errorCorrectionLevel: 'M' }).modules; let path = '';
  for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.get(x, y)) path += `M${x} ${y}h1v1h-1z`;
  return <svg viewBox={`-3 -3 ${qr.size + 6} ${qr.size + 6}`} role="img" aria-label={label} shapeRendering="crispEdges"><rect x="-3" y="-3" width={qr.size + 6} height={qr.size + 6} fill="#fff" /><path d={path} fill="#1b2322" /></svg>;
}
