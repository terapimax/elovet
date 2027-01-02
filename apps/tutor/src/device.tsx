import type { ReactNode } from 'react';
import { QrCode } from './qr.tsx';

/**
 * No computador, o app aparece dentro de um celular, com o convite para instalar ao lado.
 * No celular e no app instalado, estes elementos não ocupam espaço (ver .device em app.css).
 */
export function Device({ children }: { children: ReactNode }) {
  return <div className="stage">
    <div className="device"><div className="device-view">{children}</div></div>
    <aside className="get-app" aria-label="Instalar no celular"><h2>Leve o app no seu celular</h2><p>Aponte a câmera para o código e toque em Instalar.</p><QrCode url={`${location.origin}/app/`} label="QR Code para abrir o app no celular" /></aside>
  </div>;
}
export const scrollTop = () => { scrollTo(0, 0); document.querySelector('.device-view')?.scrollTo(0, 0); };
