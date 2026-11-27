const { spawn } = require('child_process');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { cleanIconArtifacts } = require('./dynamicCvParser');

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeUrl(url) {
  const trimmed = String(url || '').trim();
  if (/^(https?:\/\/|mailto:|tel:)/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function shortLinkLabel(link) {
  const url = String(link?.url || '').trim();
  const lbl = String(link?.label || '').trim();
  const isRawUrl = /^https?:\/\//i.test(lbl) || /^www\./i.test(lbl);
  if (link?.type === 'github' || /github\.com/i.test(url)) {
    return !isRawUrl && lbl && lbl.length <= 20 ? lbl : 'GitHub';
  }
  if (link?.type === 'linkedin' || /linkedin\.com/i.test(url)) {
    return !isRawUrl && lbl && lbl.length <= 20 ? lbl : 'LinkedIn';
  }
  if (link?.type === 'live') {
    return !isRawUrl && lbl && lbl.length <= 20 ? lbl : 'Live';
  }
  if (!isRawUrl && lbl && lbl.length <= 28) return lbl;
  return url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
}

const SVG_GITHUB = `<svg class="cv-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>`;
const SVG_EXTERNAL = `<svg class="cv-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.5 8.8v3.7a1.5 1.5 0 0 1-1.5 1.5H3.5A1.5 1.5 0 0 1 2 12.5V5a1.5 1.5 0 0 1 1.5-1.5h3.7"/><path d="M9.5 2H14v4.5"/><path d="M7 9L14 2"/></svg>`;
const SVG_LINKEDIN = `<svg class="cv-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M13.6 1H2.4C1.6 1 1 1.6 1 2.4v11.2c0 .8.6 1.4 1.4 1.4h11.2c.8 0 1.4-.6 1.4-1.4V2.4c0-.8-.6-1.4-1.4-1.4zM5.3 13H3.2V6.3h2.1V13zM4.2 5.4c-.7 0-1.2-.5-1.2-1.2 0-.7.5-1.2 1.2-1.2.7 0 1.2.5 1.2 1.2 0 .7-.5 1.2-1.2 1.2zM13 13h-2.1V9.7c0-.8 0-1.8-1.1-1.8s-1.3.9-1.3 1.7V13H6.4V6.3h2v.9h.1c.3-.5 1-1.1 2-1.1 2.1 0 2.5 1.4 2.5 3.2V13z"/></svg>`;
const SVG_MAIL = `<svg class="cv-icon-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="3" width="13" height="10" rx="1.5"/><path d="M2 4l6 4.5L14 4"/></svg>`;
const SVG_PHONE = `<svg class="cv-icon-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 11.3v2a1.3 1.3 0 0 1-1.4 1.3A12.9 12.9 0 0 1 7 12.6a12.7 12.7 0 0 1-3.9-3.9A12.9 12.9 0 0 1 1.1 3a1.3 1.3 0 0 1 1.3-1.4h2a1.3 1.3 0 0 1 1.3 1.1c.1.6.2 1.2.5 1.8a1.3 1.3 0 0 1-.3 1.4l-.8.8a10.4 10.4 0 0 0 3.9 3.9l.8-.8a1.3 1.3 0 0 1 1.4-.3c.6.2 1.2.4 1.8.5a1.3 1.3 0 0 1 1 1.3z"/></svg>`;
const SVG_GLOBE = `<svg class="cv-icon-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M1.5 8h13M8 1.5a10 10 0 0 1 0 13M8 1.5a10 10 0 0 0 0 13"/></svg>`;

function renderEntryLinkIcon(link, useIcons) {
  const href = escapeHtml(sanitizeUrl(link.url));
  const label = escapeHtml(shortLinkLabel(link));
  const isGithub = link.type === 'github' || /github\.com/i.test(link.url);
  const isLinkedin = link.type === 'linkedin' || /linkedin\.com/i.test(link.url);
  if (useIcons) {
    const svg = isGithub ? SVG_GITHUB : isLinkedin ? SVG_LINKEDIN : SVG_EXTERNAL;
    return `<a class="entry-icon-link" href="${href}" title="${label}">${svg}</a>`;
  }
  return `<a class="entry-text-link" href="${href}">${label}</a>`;
}

function renderBulletHtml(bullet) {
  const cleaned = cleanIconArtifacts(bullet);
  const colonMatch = cleaned.match(/^([A-Za-z0-9 &/+#.-]{2,24}:)\s*(.+)$/);
  if (colonMatch) {
    return `<li><strong>${escapeHtml(colonMatch[1])}</strong> ${escapeHtml(colonMatch[2])}</li>`;
  }
  return `<li>${escapeHtml(cleaned)}</li>`;
}

function renderSectionHtml(section, useIcons) {
  const heading = escapeHtml(cleanIconArtifacts(section.heading || ''));
  const parts = [`<section class="cv-section">`, `<h2 class="section-heading">${heading}</h2>`];

  if (section.layoutType === 'text' && section.text?.trim()) {
    parts.push(`<p class="summary-text">${escapeHtml(cleanIconArtifacts(section.text))}</p>`);
    parts.push(`</section>`);
    return parts.join('\n');
  }

  if (section.layoutType === 'skills') {
    parts.push(`<div class="skills-list">`);
    for (const sl of section.skillLines || []) {
      if (!sl.category?.trim() && !sl.items?.trim()) continue;
      const cat = sl.category?.trim() ? `<strong>${escapeHtml(cleanIconArtifacts(sl.category))}:</strong> ` : '';
      parts.push(`<div class="skill-line">${cat}${escapeHtml(cleanIconArtifacts(sl.items))}</div>`);
    }
    parts.push(`</div></section>`);
    return parts.join('\n');
  }

  const isProject = section.canonicalType === 'PROJECTS';
  const sep = isProject ? ' &mdash; ' : ', ';

  for (const entry of section.entries || []) {
    const title = escapeHtml(cleanIconArtifacts(entry.title || ''));
    const subtitle = entry.subtitle?.trim() ? `${sep}${escapeHtml(cleanIconArtifacts(entry.subtitle))}` : '';

    const validLinks = (entry.links || []).filter((l) => l?.url?.trim());
    const seenUrls = new Set();
    const uniqueLinks = validLinks.filter((l) => {
      const k = l.url.trim().toLowerCase().replace(/\/+$/, '');
      if (seenUrls.has(k)) return false;
      seenUrls.add(k);
      return true;
    });

    const rightItems = [];
    if (entry.dateRange?.trim()) {
      rightItems.push(`<span class="entry-date">${escapeHtml(entry.dateRange.trim())}</span>`);
    }
    if (uniqueLinks.length > 0) {
      const linksHtml = uniqueLinks
        .map((lk) => renderEntryLinkIcon(lk, useIcons))
        .join(useIcons ? '' : `<span class="link-sep">|</span>`);
      rightItems.push(`<span class="entry-links">${linksHtml}</span>`);
    }

    parts.push(`<div class="entry">`);
    parts.push(
      `<div class="entry-header"><div class="entry-title">${title}${subtitle}</div>${
        rightItems.length > 0 ? `<div class="entry-right">${rightItems.join(' ')}</div>` : ''
      }</div>`
    );

    const bullets = (entry.bullets || []).filter((b) => String(b || '').trim());
    if (bullets.length > 0) {
      parts.push(`<ul class="entry-bullets">`);
      for (const b of bullets) parts.push(renderBulletHtml(b));
      parts.push(`</ul>`);
    }
    parts.push(`</div>`);
  }

  parts.push(`</section>`);
  return parts.join('\n');
}

function buildHtmlFromDynamicCv(cv) {
  const style = cv?.styleProfile || {};
  const fontCategory = style.fontCategory ?? 'latex-serif';
  const align = style.headerAlignment === 'left' ? 'left' : 'center';
  const useIcons = (style.linkDisplay ?? 'icons') === 'icons';
  const targetPages = style.targetPageCount ?? 1;

  const fontStack =
    fontCategory === 'modern-sans'
      ? `'Inter', 'Liberation Sans', 'DejaVu Sans', system-ui, -apple-system, sans-serif`
      : `'Latin Modern Roman', 'CMU Serif', 'Nimbus Roman', 'Liberation Serif', Georgia, 'Times New Roman', serif`;

  const headerItems = [];
  if (cv?.header?.email?.trim()) {
    const email = cv.header.email.trim();
    headerItems.push(
      `<a class="contact-item" href="mailto:${escapeHtml(email)}">${useIcons ? SVG_MAIL : ''}<span>${escapeHtml(email)}</span></a>`
    );
  }
  if (cv?.header?.phone?.trim()) {
    headerItems.push(
      `<span class="contact-item">${useIcons ? SVG_PHONE : ''}<span>${escapeHtml(cv.header.phone.trim())}</span></span>`
    );
  }
  if (cv?.header?.location?.trim()) {
    headerItems.push(`<span class="contact-item"><span>${escapeHtml(cv.header.location.trim())}</span></span>`);
  }
  for (const link of cv?.header?.links || []) {
    if (!link?.url?.trim()) continue;
    const href = escapeHtml(sanitizeUrl(link.url));
    const label = escapeHtml(shortLinkLabel(link));
    const isGh = link.type === 'github' || /github\.com/i.test(link.url);
    const isLi = link.type === 'linkedin' || /linkedin\.com/i.test(link.url);
    const icon = useIcons ? (isGh ? SVG_GITHUB : isLi ? SVG_LINKEDIN : SVG_GLOBE) : '';
    headerItems.push(`<a class="contact-item" href="${href}">${icon}<span>${label}</span></a>`);
  }

  const sectionsHtml = (cv?.sections || []).map((sec) => renderSectionHtml(sec, useIcons)).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(cv?.header?.fullName || 'Resume')}</title>
<style>
  @page { size: letter; margin: 0.42in 0.48in; }
  :root {
    --font-size: 9.75pt;
    --line-height: 1.28;
    --sec-mt: 9pt;
    --sec-mb: 4pt;
    --entry-mt: 5pt;
    --bullet-mb: 1.8pt;
    --name-size: 18pt;
    --heading-size: 11.2pt;
    --title-size: 10pt;
  }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body {
    margin: 0; padding: 0; background: #ffffff; color: #111111;
    font-family: ${fontStack}; font-size: var(--font-size); line-height: var(--line-height);
  }
  a { color: inherit; text-decoration: none; }
  .cv-header { text-align: ${align}; margin-bottom: 6pt; }
  .cv-name { margin: 0; font-size: var(--name-size); font-weight: 700; letter-spacing: 0.01em; line-height: 1.15; color: #000000; }
  .cv-subtitle { margin: 2pt 0 0 0; font-size: 9.8pt; color: #333333; }
  .cv-contacts {
    margin-top: 4pt; display: flex; flex-wrap: wrap;
    justify-content: ${align === 'left' ? 'flex-start' : 'center'};
    align-items: center; gap: 4pt 10pt; font-size: 9.1pt; color: #1a1a1a;
  }
  .contact-item { display: inline-flex; align-items: center; gap: 3.5pt; white-space: nowrap; }
  .cv-section { margin-top: var(--sec-mt); }
  .section-heading {
    margin: 0 0 var(--sec-mb) 0; padding-bottom: 1.5pt; font-size: var(--heading-size); font-weight: 700;
    color: #000000; border-bottom: 0.85pt solid #1a1a1a; line-height: 1.2; page-break-after: avoid; break-after: avoid;
  }
  .summary-text { margin: 0; text-align: left; }
  .skills-list { display: flex; flex-direction: column; gap: 2pt; }
  .skill-line { margin: 0; }
  .entry { margin-top: var(--entry-mt); page-break-inside: avoid; break-inside: avoid; }
  .entry:first-of-type { margin-top: 2pt; }
  .entry-header { display: flex; justify-content: space-between; align-items: baseline; gap: 10pt; }
  .entry-title { font-size: var(--title-size); font-weight: 700; color: #000000; min-width: 0; }
  .entry-right { display: inline-flex; align-items: center; gap: 7pt; flex-shrink: 0; white-space: nowrap; }
  .entry-date { font-size: 9.4pt; font-weight: 400; color: #111111; }
  .entry-links { display: inline-flex; align-items: center; gap: 6pt; }
  .entry-icon-link { display: inline-flex; align-items: center; justify-content: center; color: #111111; line-height: 1; }
  .entry-text-link { font-size: 9pt; color: #111111; text-decoration: underline; text-underline-offset: 1.5pt; }
  .link-sep { color: #666666; font-size: 8.5pt; }
  .cv-icon { width: 11.5pt; height: 11.5pt; display: block; }
  .cv-icon-sm { width: 9.5pt; height: 9.5pt; display: block; }
  .entry-bullets { margin: 2pt 0 0 0; padding-left: 13pt; list-style-type: disc; }
  .entry-bullets li { margin-bottom: var(--bullet-mb); padding-left: 1pt; }
  .entry-bullets li:last-child { margin-bottom: 0; }
</style>
</head>
<body>
  <header class="cv-header">
    <h1 class="cv-name">${escapeHtml(cv?.header?.fullName || 'Candidate Name')}</h1>
    ${cv?.header?.subtitle?.trim() ? `<p class="cv-subtitle">${escapeHtml(cleanIconArtifacts(cv.header.subtitle))}</p>` : ''}
    ${headerItems.length > 0 ? `<div class="cv-contacts">${headerItems.join('')}</div>` : ''}
  </header>
  <main>${sectionsHtml}</main>
  <script>
    (function autoFitToTargetPages() {
      var targetPages = ${targetPages};
      if (targetPages !== 1) return;
      var maxHeightPx = Math.floor((11 - 0.86) * 96);
      var steps = [
        { fs: '9.4pt', lh: '1.24', smt: '7.5pt', smb: '3pt', emt: '4pt', bmb: '1.2pt' },
        { fs: '9.1pt', lh: '1.21', smt: '6.5pt', smb: '2.5pt', emt: '3.2pt', bmb: '0.8pt' },
        { fs: '8.8pt', lh: '1.18', smt: '5.5pt', smb: '2pt', emt: '2.5pt', bmb: '0.5pt' },
        { fs: '8.5pt', lh: '1.15', smt: '4.5pt', smb: '1.8pt', emt: '2pt', bmb: '0.3pt' }
      ];
      var root = document.documentElement;
      for (var i = 0; i < steps.length; i++) {
        if (document.body.scrollHeight <= maxHeightPx) break;
        var s = steps[i];
        root.style.setProperty('--font-size', s.fs);
        root.style.setProperty('--line-height', s.lh);
        root.style.setProperty('--sec-mt', s.smt);
        root.style.setProperty('--sec-mb', s.smb);
        root.style.setProperty('--entry-mt', s.emt);
        root.style.setProperty('--bullet-mb', s.bmb);
      }
    })();
  </script>
</body>
</html>`;
}

function runBin(bin, args, timeoutMs = 30_000) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: 'ignore' });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`${bin} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`${bin} exited with code ${code}`));
    });
  });
}

async function buildPdfFromDynamicCv(cv) {
  const html = buildHtmlFromDynamicCv(cv);
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jobradar-cvpdf-'));
  const htmlPath = path.join(tempDir, 'resume.html');
  const pdfPath = path.join(tempDir, 'resume.pdf');
  const userDataDir = path.join(tempDir, 'chrome-profile');

  try {
    await fs.writeFile(htmlPath, html, 'utf-8');
    const chromeCandidates = [
      process.env.CHROME_BIN,
      'google-chrome',
      'chromium',
      'chromium-browser'
    ].filter(Boolean);

    let lastError = null;
    for (const bin of Array.from(new Set(chromeCandidates))) {
      try {
        await runBin(bin, [
          '--headless=new',
          '--disable-gpu',
          '--no-sandbox',
          '--disable-dev-shm-usage',
          '--disable-extensions',
          `--user-data-dir=${userDataDir}`,
          '--no-pdf-header-footer',
          '--print-to-pdf-no-header',
          `--print-to-pdf=${pdfPath}`,
          `file://${htmlPath}`
        ]);
        const pdfBuffer = await fs.readFile(pdfPath);
        if (pdfBuffer.subarray(0, 5).toString('ascii') === '%PDF-') {
          return pdfBuffer;
        }
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error('Headless Chrome PDF generation failed');
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function convertDocxBufferToPdf(docxBuffer) {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jobradar-lo-'));
  const docxPath = path.join(tempDir, 'resume.docx');
  const pdfPath = path.join(tempDir, 'resume.pdf');
  try {
    await fs.writeFile(docxPath, docxBuffer);
    const bin = process.env.LIBREOFFICE_BIN || 'soffice';
    await runBin(bin, ['--headless', '--convert-to', 'pdf', '--outdir', tempDir, docxPath]);
    const pdfBuffer = await fs.readFile(pdfPath);
    if (pdfBuffer.subarray(0, 5).toString('ascii') === '%PDF-') {
      return pdfBuffer;
    }
    throw new Error('LibreOffice did not produce a valid PDF');
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

module.exports = {
  buildHtmlFromDynamicCv,
  buildPdfFromDynamicCv,
  convertDocxBufferToPdf
};

