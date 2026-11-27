const JSZip = require('jszip');
const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  ExternalHyperlink,
  AlignmentType,
  BorderStyle,
  Table,
  TableRow,
  TableCell,
  WidthType,
  TableLayoutType
} = require('docx');
const { cleanIconArtifacts } = require('./dynamicCvParser');

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
};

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

async function buildDocxFromDynamicCv(cv) {
  const fontCategory = cv?.styleProfile?.fontCategory ?? 'latex-serif';
  const font = fontCategory === 'modern-sans' ? 'Liberation Sans' : 'Liberation Serif';
  const align = cv?.styleProfile?.headerAlignment === 'left' ? AlignmentType.LEFT : AlignmentType.CENTER;
  const children = [];

  children.push(
    new Paragraph({
      alignment: align,
      spacing: { after: 50 },
      children: [
        new TextRun({
          text: cv?.header?.fullName || 'Candidate Name',
          bold: true,
          size: 34,
          font,
          color: '000000'
        })
      ]
    })
  );

  if (cv?.header?.subtitle?.trim()) {
    children.push(
      new Paragraph({
        alignment: align,
        spacing: { after: 50 },
        children: [
          new TextRun({
            text: cleanIconArtifacts(cv.header.subtitle.trim()),
            size: 19,
            font,
            color: '374151'
          })
        ]
      })
    );
  }

  const contactItems = [];
  const pushSep = () => {
    if (contactItems.length > 0) {
      contactItems.push(new TextRun({ text: '  |  ', size: 18, font, color: '6B7280' }));
    }
  };

  if (cv?.header?.email?.trim()) {
    pushSep();
    contactItems.push(
      new ExternalHyperlink({
        link: `mailto:${cv.header.email.trim()}`,
        children: [new TextRun({ text: cv.header.email.trim(), size: 18, font, color: '111827' })]
      })
    );
  }

  if (cv?.header?.phone?.trim()) {
    pushSep();
    contactItems.push(new TextRun({ text: cv.header.phone.trim(), size: 18, font, color: '111827' }));
  }

  if (cv?.header?.location?.trim()) {
    pushSep();
    contactItems.push(new TextRun({ text: cv.header.location.trim(), size: 18, font, color: '111827' }));
  }

  for (const link of cv?.header?.links || []) {
    if (!link?.url?.trim()) continue;
    pushSep();
    contactItems.push(
      new ExternalHyperlink({
        link: sanitizeUrl(link.url),
        children: [
          new TextRun({
            text: shortLinkLabel(link),
            size: 18,
            font,
            color: '111827',
            underline: {}
          })
        ]
      })
    );
  }

  if (contactItems.length > 0) {
    children.push(
      new Paragraph({
        alignment: align,
        spacing: { after: 120 },
        children: contactItems
      })
    );
  }

  for (const section of cv?.sections || []) {
    children.push(
      new Paragraph({
        spacing: { before: 130, after: 55 },
        border: {
          bottom: { color: '1F2937', space: 2, style: BorderStyle.SINGLE, size: 6 }
        },
        children: [
          new TextRun({
            text: cleanIconArtifacts(section.heading || ''),
            bold: true,
            size: 22,
            font,
            color: '000000'
          })
        ]
      })
    );

    if (section.layoutType === 'text' && section.text?.trim()) {
      children.push(
        new Paragraph({
          spacing: { after: 60, line: 235 },
          children: [
            new TextRun({
              text: cleanIconArtifacts(section.text.trim()),
              size: 19,
              font,
              color: '111827'
            })
          ]
        })
      );
      continue;
    }

    if (section.layoutType === 'skills') {
      for (const sl of section.skillLines || []) {
        if (!sl.category && !sl.items) continue;
        const runs = [];
        if (sl.category?.trim()) {
          runs.push(
            new TextRun({
              text: `${cleanIconArtifacts(sl.category.trim())}: `,
              bold: true,
              size: 19,
              font,
              color: '000000'
            })
          );
        }
        runs.push(
          new TextRun({
            text: cleanIconArtifacts(String(sl.items || '').trim()),
            size: 19,
            font,
            color: '111827'
          })
        );
        children.push(new Paragraph({ spacing: { after: 35, line: 235 }, children: runs }));
      }
      continue;
    }

    const isProject = section.canonicalType === 'PROJECTS';
    const sep = isProject ? ' — ' : ', ';

    for (const entry of section.entries || []) {
      const leftRuns = [
        new TextRun({
          text: cleanIconArtifacts(entry.title || ''),
          bold: true,
          size: 20,
          font,
          color: '000000'
        })
      ];

      if (entry.subtitle?.trim()) {
        leftRuns.push(
          new TextRun({
            text: `${sep}${cleanIconArtifacts(entry.subtitle.trim())}`,
            bold: true,
            size: 20,
            font,
            color: '000000'
          })
        );
      }

      const rightRuns = [];
      if (entry.dateRange?.trim()) {
        rightRuns.push(new TextRun({ text: entry.dateRange.trim(), size: 19, font, color: '111827' }));
      }

      const validLinks = (entry.links || []).filter((l) => l?.url?.trim());
      if (validLinks.length > 0) {
        if (rightRuns.length > 0) rightRuns.push(new TextRun({ text: '  ', size: 18, font }));
        validLinks.forEach((lk, i) => {
          if (i > 0) rightRuns.push(new TextRun({ text: '  |  ', size: 17, font, color: '6B7280' }));
          rightRuns.push(
            new ExternalHyperlink({
              link: sanitizeUrl(lk.url),
              children: [
                new TextRun({ text: shortLinkLabel(lk), size: 18, font, color: '111827', underline: {} })
              ]
            })
          );
        });
      }

      if (rightRuns.length > 0) {
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            borders: NO_BORDERS,
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 76, type: WidthType.PERCENTAGE },
                    borders: NO_BORDERS,
                    margins: { top: 60, bottom: 25, left: 0, right: 80 },
                    children: [new Paragraph({ spacing: { before: 0, after: 0 }, children: leftRuns })]
                  }),
                  new TableCell({
                    width: { size: 24, type: WidthType.PERCENTAGE },
                    borders: NO_BORDERS,
                    margins: { top: 60, bottom: 25, left: 0, right: 0 },
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.RIGHT,
                        spacing: { before: 0, after: 0 },
                        children: rightRuns
                      })
                    ]
                  })
                ]
              })
            ]
          })
        );
      } else {
        children.push(new Paragraph({ spacing: { before: 65, after: 25 }, children: leftRuns }));
      }

      for (const bullet of entry.bullets || []) {
        const cleaned = cleanIconArtifacts(bullet);
        if (!cleaned) continue;
        const colonMatch = cleaned.match(/^([A-Za-z0-9 &/+#.-]{2,24}:)\s*(.+)$/);
        const bulletRuns = colonMatch
          ? [
              new TextRun({ text: `${colonMatch[1]} `, bold: true, size: 19, font, color: '000000' }),
              new TextRun({ text: colonMatch[2], size: 19, font, color: '111827' })
            ]
          : [new TextRun({ text: cleaned, size: 19, font, color: '111827' })];

        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 24, line: 230 },
            children: bulletRuns
          })
        );
      }
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: { margin: { top: 520, right: 620, bottom: 520, left: 620 } }
        },
        children
      }
    ]
  });

  return Buffer.from(await Packer.toBuffer(doc));
}

function escapeXml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeForMatch(text) {
  return String(text || '')
    .replace(/^[•\-*▪◦‣●○■□]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function extractParagraphPlainText(pXml) {
  const parts = [];
  const regex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
  let m;
  while ((m = regex.exec(pXml)) !== null) {
    parts.push(
      (m[1] ?? '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
    );
  }
  return parts.join('').replace(/\s+/g, ' ').trim();
}

function replaceParagraphPreservingStyle(pXml, newText, boldPrefix) {
  const openTag = pXml.match(/^<w:p\b[^>]*>/)?.[0] ?? '<w:p>';
  const pPr = pXml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] ?? '';
  const rPr = pXml.match(/<w:rPr>[\s\S]*?<\/w:rPr>/)?.[0] ?? '';

  if (boldPrefix) {
    const boldRPr = rPr
      ? rPr.includes('<w:b')
        ? rPr
        : rPr.replace('</w:rPr>', '<w:b/></w:rPr>')
      : '<w:rPr><w:b/></w:rPr>';
    const rest = newText.startsWith(boldPrefix) ? newText.slice(boldPrefix.length) : newText;
    return `${openTag}${pPr}<w:r>${boldRPr}<w:t xml:space="preserve">${escapeXml(boldPrefix)}</w:t></w:r><w:r>${rPr}<w:t xml:space="preserve">${escapeXml(rest)}</w:t></w:r></w:p>`;
  }

  return `${openTag}${pPr}<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(newText)}</w:t></w:r></w:p>`;
}

function collectDynamicReplacements(originalCv, tailoredCv) {
  const replacements = [];
  for (const origSec of originalCv?.sections || []) {
    const tailSec = (tailoredCv?.sections || []).find(
      (s) => s.id === origSec.id || s.heading === origSec.heading
    );
    if (!tailSec) continue;

    if (origSec.layoutType === 'text' && tailSec.layoutType === 'text') {
      if (origSec.text?.trim() && tailSec.text?.trim() && normalizeForMatch(origSec.text) !== normalizeForMatch(tailSec.text)) {
        replacements.push({ before: origSec.text.trim(), after: tailSec.text.trim() });
      }
    }

    if (origSec.layoutType === 'skills' && tailSec.layoutType === 'skills') {
      (origSec.skillLines || []).forEach((origSl, i) => {
        const tailSl =
          (tailSec.skillLines || []).find(
            (s) => origSl.category && s.category?.toLowerCase() === origSl.category.toLowerCase()
          ) ?? (tailSec.skillLines || [])[i];
        if (!tailSl) return;
        const beforeFull = origSl.category ? `${origSl.category}: ${origSl.items}` : origSl.items;
        const afterFull = tailSl.category ? `${tailSl.category}: ${tailSl.items}` : tailSl.items;
        if (normalizeForMatch(beforeFull) !== normalizeForMatch(afterFull)) {
          replacements.push({
            before: beforeFull,
            after: afterFull,
            boldPrefix: tailSl.category ? `${tailSl.category}: ` : undefined
          });
        }
      });
    }

    if (origSec.layoutType === 'entries' && tailSec.layoutType === 'entries') {
      (origSec.entries || []).forEach((origEntry, eIdx) => {
        const tailEntry =
          (tailSec.entries || []).find((e) => e.id === origEntry.id) ?? (tailSec.entries || [])[eIdx];
        if (!tailEntry) return;
        (origEntry.bullets || []).forEach((origBullet, bIdx) => {
          const tailBullet = (tailEntry.bullets || [])[bIdx];
          if (!tailBullet) return;
          if (normalizeForMatch(origBullet) !== normalizeForMatch(tailBullet)) {
            const colonMatch = tailBullet.match(/^([A-Za-z0-9 &/+#.-]{2,24}:)\s*(.+)$/);
            replacements.push({
              before: origBullet,
              after: tailBullet,
              boldPrefix: colonMatch ? `${colonMatch[1]} ` : undefined
            });
          }
        });
      });
    }
  }
  return replacements;
}

async function patchDocxFromDynamicCv(originalDocxBuffer, originalCv, tailoredCv) {
  const replacements = collectDynamicReplacements(originalCv, tailoredCv);
  if (replacements.length === 0) {
    return { buffer: originalDocxBuffer, patchedCount: 0, totalChanges: 0 };
  }

  const zip = await JSZip.loadAsync(originalDocxBuffer);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) throw new Error('Original DOCX missing word/document.xml');

  const docXml = await docXmlFile.async('string');
  const pRegex = /<w:p\b[^>]*>[\s\S]*?<\/w:p>/g;
  const remaining = [...replacements];
  let patchedCount = 0;

  const updatedXml = docXml.replace(pRegex, (pXml) => {
    if (/<w:hyperlink\b|<w:drawing\b|<w:pict\b/.test(pXml)) return pXml;
    const plain = normalizeForMatch(extractParagraphPlainText(pXml));
    if (!plain) return pXml;

    const matchIdx = remaining.findIndex((r) => {
      const target = normalizeForMatch(r.before);
      return (
        plain === target ||
        (target.length >= 25 && (plain.includes(target.slice(0, 40)) || target.includes(plain.slice(0, 40))))
      );
    });

    if (matchIdx === -1) return pXml;
    const [rep] = remaining.splice(matchIdx, 1);
    patchedCount++;
    return replaceParagraphPreservingStyle(pXml, rep.after, rep.boldPrefix);
  });

  zip.file('word/document.xml', updatedXml);
  const patchedBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  return { buffer: patchedBuffer, patchedCount, totalChanges: replacements.length };
}

module.exports = {
  buildDocxFromDynamicCv,
  patchDocxFromDynamicCv
};

