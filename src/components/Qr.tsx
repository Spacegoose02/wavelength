import { useEffect, useState } from 'react';

/**
 * A QR code for a link, so a phone can open it from a TV screen or across the room. The QR library loads the first
 * time a code is shown, not at startup.
 */
export function Qr({ text }: { text: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let live = true;
    void import('qrcode-generator').then(({ default: qrcode }) => {
      const qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      if (live) setSvg(qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }));
    });
    return () => {
      live = false;
    };
  }, [text]);
  return <div className="hub-qr" dangerouslySetInnerHTML={{ __html: svg }} />;
}
