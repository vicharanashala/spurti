import qrcode from 'qrcode-generator';
import { VLED_LOGO, VLED_LOGO_RATIO } from './vledLogo.js';

// Draws the achievement card to a canvas and hands back a PNG.
//
// Every measurement below is the approved design's own pixel value divided by
// its 460px authoring width, then multiplied by the render width — the same
// maths the preview page does with cqw units. So the exported PNG is the card
// that was signed off, just larger. Export width is 1080 (4:5 → 1080x1350),
// which is what LinkedIn and WhatsApp want for a portrait image.
const REF = 460;
const EXPORT_W = 1080;

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO = 'ui-monospace, Menlo, monospace';

const INK = '#22414f';
const TEAL = '#1f6f86';
const GOLD = '#b9862f';
const NAVY = '#20323b';
const MUTED = '#6f8189';
const FAINT = '#8a999e';

let logoPromise = null;
function loadLogo() {
  if (!logoPromise) {
    logoPromise = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = VLED_LOGO;
    });
  }
  return logoPromise;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Shrink the type until the line fits, rather than wrapping — a two-line name
// would push the programme line into the footer.
function fitText(ctx, text, maxWidth, startPx, font, minPx) {
  let size = startPx;
  ctx.font = `700 ${size}px ${font}`;
  while (ctx.measureText(text).width > maxWidth && size > minPx) {
    size -= 1;
    ctx.font = `700 ${size}px ${font}`;
  }
  return size;
}

// `y` is the TOP of the line, not the baseline — the layout below stacks rows by
// height, and mixing baselines into that is how the spacing drifts.
function centred(ctx, text, cx, y, font, weight, size, colour, letterSpacing = 0) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  if (!letterSpacing) { ctx.fillText(text, cx, y); return; }
  // Canvas has no letter-spacing in older Safari, so space the glyphs by hand.
  const chars = [...text];
  const total = chars.reduce((w, c) => w + ctx.measureText(c).width + letterSpacing, 0) - letterSpacing;
  let x = cx - total / 2;
  ctx.textAlign = 'left';
  for (const c of chars) { ctx.fillText(c, x, y); x += ctx.measureText(c).width + letterSpacing; }
  ctx.textAlign = 'center';
}
// Wrap long text into readable lines.
function wrapText(ctx, text, maxWidth, font) {
  ctx.font = font;

  const words = String(text || '').split(/\s+/);
  const lines = [];
  let line = '';

  for (const word of words) {
    const testLine = line ? `${line} ${word}` : word;

    if (ctx.measureText(testLine).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = testLine;
    }
  }

  if (line) lines.push(line);

  return lines;
}

function drawQr(ctx, text, x, y, size) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const pad = size * 0.08;
  const cell = (size - pad * 2) / count;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, x, y, size, size, size * 0.1);
  ctx.fill();
  ctx.strokeStyle = '#e7ddc9';
  ctx.lineWidth = Math.max(1, size * 0.02);
  ctx.stroke();
  ctx.fillStyle = '#12333f';
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) ctx.fillRect(x + pad + c * cell, y + pad + r * cell, Math.ceil(cell), Math.ceil(cell));
    }
  }
}

/**
 * @param {object} a   achievement: { icon, title, period, verifyId }
 * @param {object} s   student: { name, totalSp, level }
 * @param {string} verifyUrl  absolute URL the QR resolves to
 * @returns {Promise<string>} PNG data URL
 */
export async function renderCard(a, s, verifyUrl) {
  const content = getAchievementContent(a);
  const logo = await loadLogo();
  const W = EXPORT_W;
  const H = Math.round(W * 1.25);
  const k = W / REF;                       // design px -> render px
  const u = (px) => px * k;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Rounded corners, clipped once so every band below inherits them — a square
  // PNG would show hard corners against a feed's background.
  roundRect(ctx, 0, 0, W, H, u(20));
  ctx.clip();

  // ---- ground -------------------------------------------------------------
  const ground = ctx.createLinearGradient(0, 0, W * 0.4, H);
  ground.addColorStop(0, '#fefdf9');
  ground.addColorStop(1, '#f5efe3');
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, W, H);

  // ---- header band + logo -------------------------------------------------
  const padX = u(20);
  const headerH = u(22) + (W - padX * 2) / VLED_LOGO_RATIO + u(26);
  const headBg = ctx.createLinearGradient(0, 0, 0, headerH);
  headBg.addColorStop(0, '#fffdf7');
  headBg.addColorStop(1, '#f8f3e8');
  ctx.fillStyle = headBg;
  ctx.fillRect(0, 0, W, headerH);
  ctx.strokeStyle = '#ece1ca';
  ctx.lineWidth = Math.max(1, u(1));
  ctx.beginPath();
  ctx.moveTo(0, headerH);
  ctx.lineTo(W, headerH);
  ctx.stroke();

  const logoW = W - padX * 2;
  ctx.drawImage(logo, padX, u(22), logoW, logoW / VLED_LOGO_RATIO);

  // ---- "Achievement Unlocked" pill, straddling the header rule ------------
    // Professional achievement recognition banner.
  const pillH = u(26);
  const pillFont = u(10.5);
  const pillText = 'ACHIEVEMENT RECOGNITION';
  const spacing = pillFont * 0.12;

  ctx.save();

  ctx.font = `700 ${pillFont}px ${SANS}`;

  const textW = [...pillText].reduce(
    (w, c) => w + ctx.measureText(c).width + spacing,
    0
  ) - spacing;

  const pillW = textW + u(30);
  const pillX = (W - pillW) / 2;
  const pillY = headerH - pillH / 2;

  // Clean background and subtle gold border.
  ctx.fillStyle = '#faf5ea';
  roundRect(ctx, pillX, pillY, pillW, pillH, u(4));
  ctx.fill();

  ctx.strokeStyle = GOLD;
  ctx.lineWidth = u(1);
  ctx.stroke();

  // Draw the banner text without emojis.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = TEAL;

  let px = pillX + u(15);

  for (const c of pillText) {
    ctx.fillText(c, px, pillY + pillH / 2);
    px += ctx.measureText(c).width + spacing;
  }

  ctx.restore();

  // ---- footer band (drawn before the body so the body can centre in what's left)
  const footerH = u(46) + u(28);
  const footY = H - footerH;
  const footBg = ctx.createLinearGradient(0, footY, 0, H);
  footBg.addColorStop(0, '#faf5ea');
  footBg.addColorStop(1, '#f3ecdc');
  ctx.fillStyle = footBg;
  ctx.fillRect(0, footY, W, footerH);
  ctx.strokeStyle = '#e7ddc9';
  ctx.beginPath();
  ctx.moveTo(0, footY);
  ctx.lineTo(W, footY);
  ctx.stroke();

  // ---- body ---------------------------------------------------------------
  // Rows are measured first and stacked second, so the block is genuinely
  // centred in whatever space the header and footer leave.
  const cx = W / 2;
  const bodyTop = headerH + u(24);
  const bodyBottom = footY - u(12);
  const bodyH = bodyBottom - bodyTop;
  const medalD = u(48);
  const maxTextW = W - u(56);

  const titleSize = u(24);
  const descriptionSize = u(12);

  const titleLines = wrapText(
  ctx,
  content.headline,
  maxTextW,
  `700 ${titleSize}px ${SERIF}`
);

  const descriptionLines = wrapText(
  ctx,
  content.description,
  maxTextW,
  `400 ${descriptionSize}px ${SANS}`
);

  const titleLineH = titleSize * 1.2;
  const descriptionLineH = descriptionSize * 1.4;
  const nameSize = fitText(ctx, s.name || '', maxTextW, u(28), SERIF, u(15));
  const periodSize = u(12.5);
  const awardedSize = u(11);
  const progSize = u(14);
  const institutionSize = u(15);
  const rows = [
   { h: medalD, gap: u(10) },
  {
    h: titleLines.length * titleLineH
      + u(6)
      + descriptionLines.length * descriptionLineH,
    gap: u(8)
  },
  { h: periodSize * 1.4, gap: u(10) },
  { h: u(2), gap: u(10) },
  { h: awardedSize * 1.4, gap: u(4) },
  { h: nameSize * 1.25, gap: u(4) },
  {
  h: progSize * 1.4 + u(4) + institutionSize * 1.4,
  gap: 0
}
  ];
  const blockH = rows.reduce((t, r) => t + r.h + r.gap, 0);
  let y = bodyTop + (bodyH - blockH) / 2;

  // medal disc
  const mx = cx;
  const my = y + medalD / 2;
  ctx.save();

  // Outer seal.
  ctx.beginPath();
  ctx.arc(mx, my, medalD / 2 - u(1), 0, Math.PI * 2);
  ctx.fillStyle = '#faf5ea';
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = u(1.2);
  ctx.stroke();

  // Inner decorative ring.
  ctx.beginPath();
  ctx.arc(mx, my, medalD * 0.37, 0, Math.PI * 2);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = u(0.7);
  ctx.stroke();

  // Recognition checkmark.
  ctx.beginPath();
  ctx.moveTo(mx - medalD * 0.19, my);
  ctx.lineTo(mx - medalD * 0.05, my + medalD * 0.13);
  ctx.lineTo(mx + medalD * 0.21, my - medalD * 0.17);
  ctx.strokeStyle = TEAL;
  ctx.lineWidth = u(2.8);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();

  y += rows[0].h + rows[0].gap;

  // Draw the accomplishment headline.
for (const line of titleLines) {
  centred(ctx, line, cx, y, SERIF, '700', titleSize, TEAL);
  y += titleLineH;
}

y += u(6);

// Draw the plain-English achievement explanation.
for (const line of descriptionLines) {
  centred(ctx, line, cx, y, SANS, '400', descriptionSize, INK);
  y += descriptionLineH;
}

y += rows[1].gap;

  centred(ctx, a.period || '', cx, y, SANS, '700', periodSize, GOLD);
  y += rows[2].h + rows[2].gap;

  // gold hairline between what was won and who won it
  const dw = u(46);
  const grad = ctx.createLinearGradient(cx - dw / 2, 0, cx + dw / 2, 0);
  grad.addColorStop(0, 'rgba(185,134,47,0)');
  grad.addColorStop(0.5, GOLD);
  grad.addColorStop(1, 'rgba(185,134,47,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(cx - dw / 2, y, dw, Math.max(1.5, rows[3].h));
  y += rows[3].h + rows[3].gap;

  centred(ctx, 'AWARDED TO', cx, y, SANS, '500', awardedSize, FAINT, awardedSize * 0.18);
  y += rows[4].h + rows[4].gap;

  centred(ctx, s.name || '', cx, y, SERIF, '700', nameSize, NAVY);
  y += rows[5].h + rows[5].gap;

    // Programme and institution identity.
  centred(
    ctx,
    'VLED Summership Internship',
    cx,
    y,
    SANS,
    '600',
    progSize,
    INK
  );

  y += progSize * 1.4 + u(4);

  centred(
    ctx,
    'IIT Ropar',
    cx,
    y,
    SANS,
    '700',
    institutionSize,
    TEAL
  );

  // ---- footer contents ----------------------------------------------------
  const fpad = u(24);
  const midY = footY + footerH / 2;
  // Supporting metrics with clear context for external audiences.
  const metricLabels = {
    total: 'Overall',
    attendance: 'Attendance',
    poll: 'Poll',
    spa: 'Peer Learning',
    query: 'Query',
    quiz: 'Quiz'
  };

  const metrics = [];
  const points = /^([\d,]+)\s*SP$/i.exec(
    String(a.detail || '').trim()
  );

  if (a.kind === 'rank' && points) {
    const category = metricLabels[a.board] || 'Achievement';
    const value = Number(
      points[1].replace(/,/g, '')
    ).toLocaleString('en-IN');

    if (/:reign:/.test(a.achId || '')) {
      metrics.push(`Peak ${category} Points: ${value}`);
    } else if (/:week:/.test(a.achId || '')) {
      metrics.push(`Weekly ${category} Points: ${value}`);
    } else {
      metrics.push(`${category} Points: ${value}`);
    }
  }

  if (s.totalSp != null) {
    const spText = Number(s.totalSp).toLocaleString('en-IN');
    metrics.push(`Current Spurti Points: ${spText}`);
  }

  if (s.level != null) {
    metrics.push(`Lifetime Learning Level: ${s.level}`);
  }

  ctx.save();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  ctx.font = `500 ${u(10)}px ${SANS}`;

  const metricMaxW = u(235);
  const metricGap = u(15);
  const metricStartY =
    midY - ((metrics.length - 1) * metricGap) / 2;

  metrics.forEach((metric, index) => {
    ctx.fillText(
      metric,
      fpad,
      metricStartY + index * metricGap,
      metricMaxW
    );
  });

  ctx.restore();

  const qrSize = u(46);
  const qrX = W - fpad - qrSize;
  drawQr(ctx, verifyUrl, qrX, midY - qrSize / 2, qrSize);

  ctx.textAlign = 'right';
  ctx.fillStyle = FAINT;
  ctx.font = `700 ${u(8)}px ${SANS}`;
  ctx.fillText('SCAN TO VERIFY', qrX - u(9), midY - u(3));
  ctx.fillStyle = TEAL;
  ctx.font = `700 ${u(10)}px ${MONO}`;
  ctx.fillText(a.verifyId || '', qrX - u(9), midY + u(11));

  return canvas.toDataURL('image/png');
}

// The caption is about the achievement, not about the system that issued it.
// Three beats carry it: what was won, what earning it actually involved, and a
// line worth reading. Nobody's feed needs the scoring rules explained.

// Legend's threshold is a server-side number that may well be raised later, so
// the figure is read back out of the achievement's own `detail` ("Crossed 1,500
// SP") rather than written in here — a hardcoded 1,500 would keep printing in
// captions long after the cards had stopped meaning it.
function legendPoints(a) {
  const n = /([\d,]+)\s*SP/i.exec(a.detail || '');
  return n ? `${n[1]} Spurti Points` : 'The Legend badge';
}
// Professional achievement content for external audiences.
// Presentation only: does not modify achievement calculations.
function getAchievementContent(a) {
  const rankCategories = {
    total: {
      name: 'Overall Cohort Performance',
      activity: 'overall internship activities'
    },
    attendance: {
      name: 'Internship Attendance',
      activity: 'internship standup attendance'
    },
    poll: {
      name: 'Poll Performance',
      activity: 'internship learning polls'
    },
    spa: {
      name: 'Peer Learning',
      activity: 'collaborative learning activities'
    },
    query: {
      name: 'Query Contributions',
      activity: 'internship query activities'
    },
    quiz: {
      name: 'Quiz Performance',
      activity: 'internship quizzes'
    }
  };

  if (a.kind === 'rank') {
    const category = rankCategories[a.board];
    const place = PLACE_WORD[a.place];
    const isReign = /:reign:/.test(a.achId || '');

    if (category && place) {
      if (isReign) {
        return {
          headline: `Sustained Leadership in ${category.name}`,
          description: `Maintained first place for at least seven days in the leaderboard for ${category.activity}.`
        };
      }

      return {
        headline: `${place} in ${category.name}`,
        description: `Recognised for performance in ${category.activity}.`
      };
    }
  }

  if (a.achId === 'ms:legend') {
    return {
      headline: 'Legend Achievement',
      description: `Recognised for reaching the lifetime milestone of ${legendPoints(a)}.`
    };
  }

  const level = /^ms:level:(\d+)$/.exec(a.achId || '');

  if (level) {
    const threshold = a.detail || '';

    return {
      headline: `Reached Lifetime Level ${level[1]}`,
      description: threshold
        ? `Achieved a lifetime learning milestone of ${threshold}.`
        : 'Achieved a lifetime learning milestone through internship activities.'
    };
  }

  if (a.achId === 'ms:club3600') {
    return {
      headline: 'Internship Attendance Goal Completed',
      description: 'Completed 60 hours (3,600 minutes) of internship standup attendance.'
    };
  }

  return {
    headline: a.title || 'Achievement Recognition',
    description: a.detail || 'Recognised for an internship achievement.'
  };
}


const PLACE_WORD = { 1: '1st place', 2: '2nd place', 3: '3rd place' };

// No profile link in the text: LinkedIn only turns a name into a real tag when
// it is picked from the composer's @-dropdown, so a pasted link notifies nobody
// and just reads like a footnote. The modal asks for the @-tag instead.
// Hashtags do survive a paste, which is why they stay.
export function shareCaption(a, verifyUrl = '') {
  const content = getAchievementContent(a);

  const lines = [
    content.headline,
    '',
    content.description,
    '',
    'Programme: VLED Summership Internship',
    'Institution: IIT Ropar'
  ];

  if (a.period && a.period !== 'All-time') {
    lines.push(`Achievement period: ${a.period}`);
  }

  if (verifyUrl) {
    lines.push(
      '',
      'Verify this achievement:',
      verifyUrl
    );
  }

  lines.push(
    '',
    '#Spurti #SpurtiPoints #Vicharanashala #VLEDSummership #IITRopar'
  );

  return lines.join('\n');
}

// A PNG data URL as a File, so it can go into navigator.share({ files }) — that
// is the one path that puts the picture into the post without a download.
export function dataUrlToFile(dataUrl, filename) {
  const [head, b64] = String(dataUrl).split(',');
  const mime = (head.match(/data:([^;]+)/) || [])[1] || 'image/png';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], filename, { type: mime });
}

export function downloadDataUrl(dataUrl, filename) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
