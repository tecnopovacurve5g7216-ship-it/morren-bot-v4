const sharp = require('sharp');

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Pecah satu kata yang terlalu panjang agar tidak keluar kotak stiker
 */
function splitLongWord(word, maxChars) {
  const chunks = [];
  let i = 0;
  while (i < word.length) {
    chunks.push(word.slice(i, i + maxChars));
    i += maxChars;
  }
  return chunks;
}

/**
 * Word-wrap teks sesuai batas karakter per baris
 */
function wrapText(text, maxChars) {
  const safeMax = Math.max(2, maxChars);
  const paragraphs = text.split(/\r?\n/);
  const lines = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';

    for (const word of words) {
      if (word.length > safeMax) {
        if (current) {
          lines.push(current);
          current = '';
        }
        const parts = splitLongWord(word, safeMax);
        for (let p = 0; p < parts.length - 1; p++) {
          lines.push(parts[p]);
        }
        current = parts[parts.length - 1];
      } else if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= safeMax) {
        current += ' ' + word;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }

  return lines;
}

/**
 * Cari ukuran font terbesar agar teks pas di kanvas 512x512 tanpa terpotong
 */
function calculateBestLayout(text, boxWidth, boxHeight, widthFactor = 0.56, lineHeight = 1.15) {
  const cleaned = text.trim() || 'haloo';
  const maxFont = 132;
  const minFont = 14;

  for (let fontSize = maxFont; fontSize >= minFont; fontSize -= 2) {
    const maxChars = Math.floor(boxWidth / (fontSize * widthFactor));
    const lines = wrapText(cleaned, maxChars);
    const totalHeight = lines.length * fontSize * lineHeight;
    const longestLine = Math.max(...lines.map((l) => l.length));
    const estimatedWidth = longestLine * fontSize * widthFactor;

    if (totalHeight <= boxHeight && estimatedWidth <= boxWidth) {
      return { fontSize, lines, lineHeight };
    }
  }

  const fallbackFont = 14;
  const fallbackChars = Math.floor(boxWidth / (fallbackFont * widthFactor));
  return {
    fontSize: fallbackFont,
    lines: wrapText(cleaned, fallbackChars).slice(0, 26),
    lineHeight,
  };
}

/**
 * Generate buffer stiker WebP 512x512 gaya .brat
 * Default: background putih (#FFFFFF), tulisan hitam (#000000), auto-fit!
 */
async function createBratSticker(text, options = {}) {
  const size = 512;
  const padding = options.padding ?? 38;
  const boxWidth = size - padding * 2;
  const boxHeight = size - padding * 2;

  const bg = options.bg || '#FFFFFF';
  const fg = options.fg || '#000000';
  const align = options.align || 'center'; // 'center' | 'left'
  const weight = options.weight || '700';
  const fontStyle = options.italic ? 'italic' : 'normal';
  const transform = options.upper ? text.toUpperCase() : options.lower ? text.toLowerCase() : text;
  const blur = options.blur || 0;

  const { fontSize, lines, lineHeight } = calculateBestLayout(transform, boxWidth, boxHeight, 0.58, 1.14);
  const stepY = fontSize * lineHeight;
  const totalHeight = lines.length * stepY;
  const startY = (size - totalHeight) / 2 + fontSize * 0.82;

  let textAnchor = 'middle';
  let xPos = size / 2;
  if (align === 'left') {
    textAnchor = 'start';
    xPos = padding;
  }

  const tspans = lines
    .map((line, idx) => {
      const y = startY + idx * stepY;
      return `<text x="${xPos}" y="${y.toFixed(1)}" text-anchor="${textAnchor}" fill="${fg}" font-family="DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="${weight}" font-style="${fontStyle}" letter-spacing="-0.02em">${escapeXml(line)}</text>`;
    })
    .join('\n  ');

  const filterDef =
    blur > 0
      ? `<defs><filter id="b"><feGaussianBlur stdDeviation="${blur}" /></filter></defs>`
      : '';
  const groupAttr = blur > 0 ? ' filter="url(#b)"' : '';

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
  ${filterDef}
  <rect width="${size}" height="${size}" fill="${bg}" />
  <g${groupAttr}>
  ${tspans}
  </g>
</svg>`;

  const webpBuffer = await sharp(Buffer.from(svg))
    .resize(512, 512)
    .webp({ quality: 92 })
    .toBuffer();

  return webpBuffer;
}

/**
 * Konversi gambar biasa (buffer jpg/png) menjadi stiker WebP 512x512
 */
async function imageToSticker(inputBuffer, options = {}) {
  const fit = options.crop ? 'cover' : 'contain';
  return sharp(inputBuffer)
    .resize(512, 512, {
      fit,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .webp({ quality: 88 })
    .toBuffer();
}

/**
 * Konversi stiker WebP kembali menjadi PNG
 */
async function stickerToImage(webpBuffer) {
  return sharp(webpBuffer).png().toBuffer();
}


const IQC_THEMES = {
  hijau:    { name: 'Hijau',         bg: '#E7FFDB', bubble: '#D9FDD3', fg: '#111B21', sub: '#667781', dark: false },
  pink:     { name: 'Pink',          bg: '#FFF0F5', bubble: '#FFD6E7', fg: '#2D1422', sub: '#7A4B63', dark: false },
  biru:     { name: 'Biru',          bg: '#EAF4FF', bubble: '#CFE7FF', fg: '#0F2540', sub: '#4E6B8A', dark: false },
  ungu:     { name: 'Ungu',          bg: '#F3EEFF', bubble: '#E2D4FF', fg: '#241442', sub: '#6A5491', dark: false },
  pantai:   { name: 'Pantai',        bg: '#FFF8E8', bubble: '#D5F5F0', fg: '#13313B', sub: '#4F7785', dark: false },
  gelap:    { name: 'Gelap Hijau',   bg: '#0B141A', bubble: '#005C4B', fg: '#E9EDEF', sub: '#AEBAC1', dark: true },
  navy:     { name: 'Gelap Biru',    bg: '#0A1020', bubble: '#1E3A5F', fg: '#E8F0FE', sub: '#9FB3CE', dark: true },
  merah:    { name: 'Gelap Merah',   bg: '#1A0B0E', bubble: '#5C1A24', fg: '#FEECEC', sub: '#CFA5AB', dark: true },
  magenta:  { name: 'Gelap Magenta', bg: '#1A0B1E', bubble: '#5A1B66', fg: '#FBEAFE', sub: '#CEA7D6', dark: true },
  malam:    { name: 'Malam',         bg: '#0E0E12', bubble: '#22242C', fg: '#F3F4F6', sub: '#9CA3AF', dark: true },
};

/**
 * Render gambar bubble chat ala iPhone Quoted Chat (IQC) dengan status bar, tail bubble, dan kutipan opsional
 */
async function createIqcImage(text, themeKey = 'hijau', timeStr = '01.21', incoming = false, quoteText = '', quoteAuthor = '') {
  const theme = IQC_THEMES[themeKey] || IQC_THEMES.hijau;
  const W = 720;
  const lines = wrapText(text.trim() || 'halo kamu!', 31).slice(0, 14);
  const qLines = quoteText ? wrapText(quoteText.trim(), 34).slice(0, 3) : [];
  const lineH = 38;
  const bubblePadX = 28;
  const bubblePadY = 22;
  const quoteH = qLines.length ? qLines.length * 26 + 44 : 0;
  const longest = Math.max(...lines.map((l) => l.length), ...qLines.map((l) => l.length), 8);
  const bubbleW = Math.min(580, Math.max(250, longest * 16 + bubblePadX * 2 + 54));
  const bubbleH = quoteH + lines.length * lineH + bubblePadY * 2 + 26;
  const statusBarH = 64;
  const H = Math.max(320, statusBarH + bubbleH + 120);

  const bx = incoming ? 52 : W - bubbleW - 52;
  const by = statusBarH + Math.round((H - statusBarH - bubbleH) / 2);

  // Subtle status bar (iPhone style)
  const barFg = theme.dark ? '#F4F4F5' : '#18181B';
  const statusSvg = `
    <text x="48" y="42" fill="${barFg}" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="22" font-weight="700">${escapeXml(timeStr)}</text>
    <rect x="${W - 86}" y="26" width="38" height="19" rx="5" fill="none" stroke="${barFg}" stroke-width="2" />
    <rect x="${W - 83}" y="29" width="27" height="13" rx="3" fill="${barFg}" />
    <rect x="${W - 46}" y="31" width="3" height="9" rx="1" fill="${barFg}" />
  `;

  // Optional quoted reply box inside bubble
  let quoteSvg = '';
  let textStartY = by + bubblePadY + 26;
  if (qLines.length) {
    const qBg = theme.dark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.06)';
    const qAccent = theme.dark ? '#34D399' : '#059669';
    const qBoxY = by + 16;
    const qBoxH = qLines.length * 26 + 34;
    const authorLabel = escapeXml(quoteAuthor || 'Balasan');
    const qTspans = qLines
      .map((l, i) => `<text x="${bx + 30}" y="${qBoxY + 46 + i * 26}" fill="${theme.sub}" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="20">${escapeXml(l)}</text>`)
      .join('\n');
    quoteSvg = `
      <rect x="${bx + 14}" y="${qBoxY}" width="${bubbleW - 28}" height="${qBoxH}" rx="12" fill="${qBg}" />
      <rect x="${bx + 14}" y="${qBoxY}" width="5" height="${qBoxH}" rx="2" fill="${qAccent}" />
      <text x="${bx + 30}" y="${qBoxY + 22}" fill="${qAccent}" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="18" font-weight="700">${authorLabel}</text>
      ${qTspans}
    `;
    textStartY = qBoxY + qBoxH + 34;
  }

  // Message bubble tail triangle
  const tailSvg = incoming
    ? `<path d="M ${bx + 2} ${by + bubbleH - 28} L ${bx - 16} ${by + bubbleH - 12} L ${bx + 8} ${by + bubbleH - 10} Z" fill="${theme.bubble}" />`
    : `<path d="M ${bx + bubbleW - 2} ${by + bubbleH - 28} L ${bx + bubbleW + 16} ${by + bubbleH - 12} L ${bx + bubbleW - 8} ${by + bubbleH - 10} Z" fill="${theme.bubble}" />`;

  const tspans = lines
    .map((line, i) => `<text x="${bx + bubblePadX}" y="${textStartY + i * lineH}" fill="${theme.fg}" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="28" font-weight="500">${escapeXml(line)}</text>`)
    .join('\n  ');

  const ticks = incoming ? '' : ' ✓✓';
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${W}" height="${H}" fill="${theme.bg}" />
  ${statusSvg}
  ${tailSvg}
  <rect x="${bx}" y="${by}" width="${bubbleW}" height="${bubbleH}" rx="24" ry="24" fill="${theme.bubble}" />
  ${quoteSvg}
  ${tspans}
  <text x="${bx + bubbleW - 24}" y="${by + bubbleH - 18}" text-anchor="end" fill="${theme.sub}" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="18">${escapeXml(timeStr + ticks)}</text>
</svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}


const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

/**
 * Konversi video menjadi stiker WebP animasi 512x512 (maks 7 detik) + ekstrak audio MP3/OGG via ffmpeg
 */
function videoToAnimatedSticker(videoBuffer) {
  return new Promise((resolve, reject) => {
    const id = `morren_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const tmpDir = os.tmpdir();
    const inFile = path.join(tmpDir, `${id}.mp4`);
    const outWebp = path.join(tmpDir, `${id}.webp`);
    const outAudio = path.join(tmpDir, `${id}.mp3`);

    fs.writeFileSync(inFile, videoBuffer);

    const webpArgs = [
      '-y', '-i', inFile, '-t', '7',
      '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,fps=15,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000',
      '-vcodec', 'libwebp', '-lossless', '0', '-q:v', '60', '-loop', '0', '-an', '-vsync', '0',
      outWebp,
    ];

    execFile('ffmpeg', webpArgs, { timeout: 30000 }, (err) => {
      if (err) {
        cleanup();
        return reject(new Error('Gagal memproses video ke stiker (pastikan ffmpeg tersedia): ' + err.message));
      }
      const stickerBuf = fs.existsSync(outWebp) ? fs.readFileSync(outWebp) : null;
      if (!stickerBuf) {
        cleanup();
        return reject(new Error('Output stiker kosong.'));
      }

      // Ekstrak audio (jika video memiliki suara)
      const audioArgs = ['-y', '-i', inFile, '-t', '7', '-vn', '-acodec', 'libmp3lame', '-q:a', '4', outAudio];
      execFile('ffmpeg', audioArgs, { timeout: 15000 }, (audErr) => {
        const audioBuf = !audErr && fs.existsSync(outAudio) && fs.statSync(outAudio).size > 256
          ? fs.readFileSync(outAudio)
          : null;
        cleanup();
        resolve({ stickerBuf, audioBuf });
      });
    });

    function cleanup() {
      for (const f of [inFile, outWebp, outAudio]) {
        try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (_) {}
      }
    }
  });
}

module.exports = {
  createBratSticker,
  imageToSticker,
  stickerToImage,
  videoToAnimatedSticker,
  calculateBestLayout,
  createIqcImage,
  IQC_THEMES,
};
