import QRCode from 'qrcode';
import { LinkQrConfig } from '../types/index.ts';

function sanitizeHexColor(color: string | undefined, fallback: string): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

/**
 * Generates high-resolution PNG Data URL for a given campaign URL,
 * supporting custom colors, rounded dot modules, and centered brand logo in browser environments.
 */
export async function generateQRCodeDataUrl(
  text: string,
  options?: LinkQrConfig
): Promise<string> {
  const fgColor = sanitizeHexColor(options?.fgColor, '#000000');
  const bgColor = sanitizeHexColor(options?.bgColor, '#FFFFFF');
  const hasLogo = Boolean(options?.logoDataUrl);
  const errorCorrectionLevel = hasLogo || options?.style === 'dots' ? 'H' : 'M';

  try {
    // Styled browser canvas rendering (dots and/or embedded logo)
    if (typeof document !== 'undefined' && (hasLogo || options?.style === 'dots')) {
      const qr = QRCode.create(text, { errorCorrectionLevel });
      const moduleCount = qr.modules.size;
      const quietZone = 2;
      const size = 512;
      const cellSize = size / (moduleCount + quietZone * 2);

      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, size, size);

        ctx.fillStyle = fgColor;
        for (let r = 0; r < moduleCount; r++) {
          for (let c = 0; c < moduleCount; c++) {
            if (!qr.modules.get(r, c)) continue;
            const x = (c + quietZone) * cellSize;
            const y = (r + quietZone) * cellSize;

            if (options?.style === 'dots') {
              ctx.beginPath();
              ctx.arc(x + cellSize / 2, y + cellSize / 2, cellSize * 0.42, 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.fillRect(x, y, Math.ceil(cellSize), Math.ceil(cellSize));
            }
          }
        }

        if (options?.logoDataUrl) {
          try {
            const img = await new Promise<HTMLImageElement>((resolve, reject) => {
              const image = new Image();
              image.crossOrigin = 'anonymous';
              image.onload = () => resolve(image);
              image.onerror = () => reject(new Error('Failed to load QR logo'));
              image.src = options.logoDataUrl!;
            });

            const badgeSize = Math.round(size * 0.22);
            const badgeX = Math.round((size - badgeSize) / 2);
            const badgeY = Math.round((size - badgeSize) / 2);
            const radius = 14;

            // Crisp background cutout for centered logo
            ctx.fillStyle = bgColor;
            ctx.beginPath();
            ctx.moveTo(badgeX + radius, badgeY);
            ctx.arcTo(badgeX + badgeSize, badgeY, badgeX + badgeSize, badgeY + badgeSize, radius);
            ctx.arcTo(badgeX + badgeSize, badgeY + badgeSize, badgeX, badgeY + badgeSize, radius);
            ctx.arcTo(badgeX, badgeY + badgeSize, badgeX, badgeY, radius);
            ctx.arcTo(badgeX, badgeY, badgeX + badgeSize, badgeY, radius);
            ctx.closePath();
            ctx.fill();

            const pad = Math.round(badgeSize * 0.12);
            ctx.drawImage(img, badgeX + pad, badgeY + pad, badgeSize - pad * 2, badgeSize - pad * 2);
          } catch {
            // Skip broken logo gracefully while keeping valid scannable QR
          }
        }

        return canvas.toDataURL('image/png');
      }
    }

    return await QRCode.toDataURL(text, {
      width: 512,
      margin: 2,
      color: {
        dark: fgColor,
        light: bgColor
      },
      errorCorrectionLevel
    });
  } catch (err) {
    console.error('Failed to generate QR code data URL:', err);
    return '';
  }
}

/**
 * Generates clean SVG markup string for a given campaign URL, supporting custom colors and dot styling.
 */
export async function generateQRCodeSvg(
  text: string,
  options?: LinkQrConfig
): Promise<string> {
  const fgColor = sanitizeHexColor(options?.fgColor, '#000000');
  const bgColor = sanitizeHexColor(options?.bgColor, '#FFFFFF');
  const errorCorrectionLevel = options?.logoDataUrl || options?.style === 'dots' ? 'H' : 'M';

  try {
    if (options?.style === 'dots') {
      const qr = QRCode.create(text, { errorCorrectionLevel });
      const count = qr.modules.size;
      const quiet = 2;
      const total = count + quiet * 2;
      const circles: string[] = [];
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.modules.get(r, c)) {
            const cx = (c + quiet + 0.5).toFixed(2);
            const cy = (r + quiet + 0.5).toFixed(2);
            circles.push(`<circle cx="${cx}" cy="${cy}" r="0.42" fill="${fgColor}"/>`);
          }
        }
      }
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="geometricPrecision"><rect width="${total}" height="${total}" fill="${bgColor}"/>${circles.join('')}</svg>`;
    }

    return await QRCode.toString(text, {
      type: 'svg',
      margin: 2,
      color: {
        dark: fgColor,
        light: bgColor
      },
      errorCorrectionLevel
    });
  } catch (err) {
    console.error('Failed to generate QR code SVG:', err);
    return '';
  }
}

export interface VCardInput {
  fullName: string;
  organization?: string;
  title?: string;
  phone?: string;
  email?: string;
  website?: string;
}

/**
 * Generates standard RFC 3.0 vCard payload for contact QR scanning.
 */
export function generateVCardPayload(input: VCardInput): string {
  const clean = (s?: string) => (s || '').replace(/[\r\n;]/g, ' ').trim();
  const fullName = clean(input.fullName) || 'Contact';
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${fullName}`
  ];
  const parts = fullName.split(/\s+/);
  const lastName = parts.length > 1 ? parts.slice(1).join(' ') : '';
  const firstName = parts[0] || '';
  lines.push(`N:${lastName};${firstName};;;`);
  if (input.organization) lines.push(`ORG:${clean(input.organization)}`);
  if (input.title) lines.push(`TITLE:${clean(input.title)}`);
  if (input.phone) lines.push(`TEL;TYPE=CELL:${clean(input.phone)}`);
  if (input.email) lines.push(`EMAIL;TYPE=INTERNET:${clean(input.email)}`);
  if (input.website) lines.push(`URL:${clean(input.website)}`);
  lines.push('END:VCARD');
  return lines.join('\n');
}
