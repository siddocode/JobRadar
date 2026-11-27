const JSZip = require('jszip');
const { XMLParser } = require('fast-xml-parser');

const SECTION_PATTERNS = [
  {
    type: 'SUMMARY',
    regex: /^(professional\s+summary|summary|profile|about\s+me|career\s+objective|objective|executive\s+summary)$/i
  },
  {
    type: 'EDUCATION',
    regex: /^(education|academic\s+background|academics|qualifications)$/i
  },
  {
    type: 'INTERNSHIPS',
    regex: /^(internships?|internship\s+experience)$/i
  },
  {
    type: 'EXPERIENCE',
    regex: /^(work\s+experience|professional\s+experience|experience|employment\s+history|career\s+history)$/i
  },
  {
    type: 'SKILLS',
    regex: /^(technical\s+skills|skills|core\s+competencies|technologies|skills\s*&\s*technologies|tech\s+stack)$/i
  },
  {
    type: 'PROJECTS',
    regex: /^(projects|personal\s+projects|key\s+projects|selected\s+projects|academic\s+projects|featured\s+projects|technical\s+projects)$/i
  },
  {
    type: 'CERTIFICATIONS',
    regex: /^(certifications?|licenses?\s*&\s*certifications?|courses?\s*&\s*certifications?)$/i
  },
  {
    type: 'ACHIEVEMENTS',
    regex: /^(achievements?|awards?|honors?\s*&\s*awards?|accomplishments?|honours?)$/i
  }
];

function classifySectionHeading(line) {
  const cleaned = String(line || '')
    .trim()
    .replace(/[:|•\-–—]+$/g, '')
    .trim();
  if (!cleaned || cleaned.length > 60) return null;
  for (const entry of SECTION_PATTERNS) {
    if (entry.regex.test(cleaned)) {
      return entry.type;
    }
  }
  return null;
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function dedupeHyperlinks(links) {
  const seen = new Set();
  const result = [];
  for (const link of links) {
    if (!link?.url) continue;
    const key = link.url.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(link);
    }
  }
  return result;
}

function detectSections(paragraphs) {
  const sections = [];
  let current = {
    id: 'section-header',
    heading: 'Header',
    canonicalType: 'HEADER',
    startParagraphIndex: 0,
    endParagraphIndex: 0,
    lines: []
  };

  for (let i = 0; i < paragraphs.length; i++) {
    const p = paragraphs[i];
    const detected = classifySectionHeading(p.text);
    if (detected) {
      if (current.lines.length > 0 || current.canonicalType !== 'HEADER') {
        current.endParagraphIndex = Math.max(current.startParagraphIndex, i - 1);
        sections.push(current);
      }
      current = {
        id: `section-${detected.toLowerCase()}-${i}`,
        heading: p.text,
        canonicalType: detected,
        startParagraphIndex: i,
        endParagraphIndex: i,
        lines: []
      };
    } else {
      current.lines.push(p.text);
      current.endParagraphIndex = i;
    }
  }

  if (current.lines.length > 0 || sections.length === 0) {
    sections.push(current);
  }

  return sections;
}

function extractTextFromParagraphXml(pXml, relsMap) {
  const styleMatch = pXml.match(/<w:pStyle\s+w:val="([^"]+)"/);
  const style = styleMatch?.[1];
  const hyperlinks = [];

  const hlRegex = /<w:hyperlink\b([^>]*)>([\s\S]*?)<\/w:hyperlink>/g;
  let hlMatch;
  while ((hlMatch = hlRegex.exec(pXml)) !== null) {
    const attrs = hlMatch[1] ?? '';
    const inner = hlMatch[2] ?? '';
    const rIdMatch = attrs.match(/r:id="([^"]+)"/);
    const rId = rIdMatch?.[1];
    const url = rId ? relsMap.get(rId) : undefined;
    const anchorParts = [];
    const tRegex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
    let tMatch;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      anchorParts.push(decodeXmlEntities(tMatch[1] ?? ''));
    }
    const anchorText = anchorParts.join('').trim();
    if (url) {
      hyperlinks.push({ text: anchorText || url, url });
    }
  }

  const tokens = [];
  const tokenRegex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/?>/g;
  let match;
  while ((match = tokenRegex.exec(pXml)) !== null) {
    if (match[1] !== undefined) {
      tokens.push(decodeXmlEntities(match[1]));
    } else if (match[0].startsWith('<w:tab')) {
      tokens.push(' | ');
    } else {
      tokens.push('\n');
    }
  }

  const text = tokens.join('').replace(/[ \t]+/g, ' ').trim();
  return { text, hyperlinks, style };
}

async function extractDocxDocument(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('Invalid DOCX: missing word/document.xml');
  }
  const docXml = await docXmlFile.async('string');

  const relsMap = new Map();
  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (relsFile) {
    const relsXml = await relsFile.async('string');
    const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
    const parsed = parser.parse(relsXml);
    const rels = parsed?.Relationships?.Relationship;
    const relList = Array.isArray(rels) ? rels : rels ? [rels] : [];
    for (const rel of relList) {
      if (rel?.['@_Id'] && rel?.['@_Target']) {
        const type = String(rel['@_Type'] ?? '');
        if (type.includes('hyperlink') || String(rel['@_TargetMode']) === 'External') {
          relsMap.set(String(rel['@_Id']), String(rel['@_Target']));
        }
      }
    }
  }

  const fontsSet = new Set();
  const fontRegex = /w:ascii="([^"]+)"/g;
  let fm;
  while ((fm = fontRegex.exec(docXml)) !== null) {
    if (fm[1]) fontsSet.add(fm[1]);
  }

  const sizesSet = new Set();
  const szRegex = /<w:sz\s+w:val="(\d+)"/g;
  let sm;
  while ((sm = szRegex.exec(docXml)) !== null) {
    if (sm[1]) sizesSet.add(Number(sm[1]));
  }

  const hasTables = /<w:tbl\b/.test(docXml);

  const paragraphs = [];
  const allHyperlinks = [];
  const pRegex = /<w:p\b[^>]*>[\s\S]*?<\/w:p>/g;
  let pMatch;
  let idx = 0;

  while ((pMatch = pRegex.exec(docXml)) !== null) {
    const pXml = pMatch[0];
    const beforeP = docXml.slice(Math.max(0, pMatch.index - 200), pMatch.index);
    const isTableCell = /<w:tc\b[^>]*>(?:(?!<\/w:tc>)[\s\S])*$/.test(beforeP);
    const { text, hyperlinks, style } = extractTextFromParagraphXml(pXml, relsMap);

    if (hyperlinks.length > 0) {
      allHyperlinks.push(...hyperlinks);
    }

    if (text) {
      const isHeading =
        Boolean(style && /heading/i.test(style)) ||
        classifySectionHeading(text) !== null;
      paragraphs.push({
        index: idx,
        text,
        style,
        isTableCell,
        isHeading,
        hyperlinks
      });
    }
    idx++;
  }

  for (const name of Object.keys(zip.files)) {
    if (/^word\/_rels\/(header|footer)\d+\.xml\.rels$/i.test(name)) {
      const hfRels = await zip.files[name].async('string');
      const targetRegex = /Target="((?:https?:\/\/|mailto:)[^"]+)"/g;
      let tm;
      while ((tm = targetRegex.exec(hfRels)) !== null) {
        if (tm[1] && !allHyperlinks.some((h) => h.url === tm[1])) {
          allHyperlinks.push({ text: tm[1], url: tm[1] });
        }
      }
    }
  }

  const rawText = paragraphs.map((p) => p.text).join('\n');
  const sections = detectSections(paragraphs);

  return {
    fileType: 'DOCX',
    rawText,
    paragraphs,
    sections,
    hyperlinks: dedupeHyperlinks(allHyperlinks),
    styleMetadata: {
      fonts: Array.from(fontsSet),
      fontSizesHalfPt: Array.from(sizesSet).sort((a, b) => a - b),
      hasTables,
      paragraphCount: paragraphs.length,
      pageCountEstimate: Math.max(1, Math.ceil(rawText.length / 2600))
    }
  };
}

async function extractPdfDocument(buffer) {
  const paragraphs = [];
  const allHyperlinks = [];
  let pageCount = 1;
  let usedPdfJs = false;
  const detectedFonts = new Set();
  const detectedFontSizesHalfPt = new Set();
  let detectedFontCategory = 'latex-serif';
  let detectedHeaderAlignment = 'center';
  let usesLinkIcons = false;

  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      disableFontFace: true,
      isEvalSupported: false
    });
    const pdf = await loadingTask.promise;
    pageCount = pdf.numPages;
    usedPdfJs = true;

    let serifHits = 0;
    let sansHits = 0;
    let latexHits = 0;
    let firstLineChecked = false;
    let pIndex = 0;

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1 });

      const annotations = await page.getAnnotations();
      const pageLinks = [];
      for (const ann of annotations) {
        const uri = ann.url || ann.unsafeUrl;
        if (typeof uri === 'string' && uri.trim()) {
          const cleanUri = uri.trim();
          allHyperlinks.push({ text: cleanUri, url: cleanUri });
          const rect = ann.rect;
          const x1 = Array.isArray(rect) && rect.length >= 4 ? rect[0] : -9999;
          const y1 = Array.isArray(rect) && rect.length >= 4 ? rect[1] : -9999;
          const x2 = Array.isArray(rect) && rect.length >= 4 ? rect[2] : -9999;
          const y2 = Array.isArray(rect) && rect.length >= 4 ? rect[3] : -9999;
          const midY = Array.isArray(rect) && rect.length >= 4 ? (y1 + y2) / 2 : -9999;
          const boxWidth = Math.abs(x2 - x1);
          const isIconBox = boxWidth > 0 && boxWidth <= 26;
          if (isIconBox) usesLinkIcons = true;
          pageLinks.push({ url: cleanUri, midY, x1, x2, y1, y2, isIconBox });
        }
      }

      const textContent = await page.getTextContent();
      const stylesMap = textContent.styles || {};
      const linesMap = new Map();

      for (const item of textContent.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const transform = item.transform || [];
        const x = transform[4] ?? 0;
        const rawY = transform[5] ?? 0;
        const y = Math.round(rawY / 3) * 3;
        const itemWidth = typeof item.width === 'number' ? item.width : 0;
        const fontSizePt = Math.round(
          Math.max(Math.abs(transform[0] ?? 0), Math.abs(transform[3] ?? 0)) * 2
        );
        if (fontSizePt >= 12 && fontSizePt <= 60) {
          detectedFontSizesHalfPt.add(fontSizePt);
        }

        const fontName = 'fontName' in item ? String(item.fontName || '') : '';
        const styleEntry = stylesMap[fontName];
        const fam = styleEntry?.fontFamily || '';
        if (fam) detectedFonts.add(fam);
        if (/cmr|cmbx|cmti|lmroman|computer\s*modern|latin\s*modern/i.test(`${fontName} ${fam}`)) {
          latexHits++;
          serifHits++;
        } else if (/sans/i.test(fam)) {
          sansHits++;
        } else if (/serif|times|georgia|garamond|cambria/i.test(fam)) {
          serifHits++;
        }

        const itemMidX = x + itemWidth / 2;
        const insideIconLink = pageLinks.some(
          (pl) =>
            pl.isIconBox &&
            itemMidX >= pl.x1 - 4 &&
            itemMidX <= pl.x2 + 4 &&
            rawY >= pl.y1 - 6 &&
            rawY <= pl.y2 + 6 &&
            item.str.trim().length <= 3
        );
        if (insideIconLink) continue;

        const existing = linesMap.get(y) ?? [];
        existing.push({ x, width: itemWidth, str: item.str });
        linesMap.set(y, existing);
      }

      const sortedYs = Array.from(linesMap.keys()).sort((a, b) => b - a);
      const usedLinkIndices = new Set();
      for (const y of sortedYs) {
        const lineItems = (linesMap.get(y) ?? []).sort((a, b) => a.x - b.x);

        if (!firstLineChecked && pageNum === 1 && lineItems.length > 0) {
          firstLineChecked = true;
          const minX = lineItems[0].x;
          const last = lineItems[lineItems.length - 1];
          const maxX = last.x + last.width;
          const lineCenter = (minX + maxX) / 2;
          const pageCenter = viewport.width / 2;
          detectedHeaderAlignment =
            Math.abs(lineCenter - pageCenter) <= viewport.width * 0.12 ? 'center' : 'left';
        }

        const lineText = lineItems
          .map((i) => i.str)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (lineText) {
          const lineHyperlinks = [];
          pageLinks.forEach((pl, idx) => {
            if (!usedLinkIndices.has(idx) && Math.abs(pl.midY - y) <= 12) {
              usedLinkIndices.add(idx);
              lineHyperlinks.push({ text: pl.url, url: pl.url });
            }
          });
          paragraphs.push({
            index: pIndex++,
            text: lineText,
            isHeading: classifySectionHeading(lineText) !== null,
            hyperlinks: lineHyperlinks
          });
        }
      }
    }

    if (latexHits > 0 || (serifHits >= sansHits && serifHits > 0)) {
      detectedFontCategory = latexHits > 0 ? 'latex-serif' : 'classic-serif';
    } else if (sansHits > serifHits) {
      detectedFontCategory = 'modern-sans';
    }
  } catch (err) {
    console.warn('[cvExtractor] pdfjs-dist extraction fallback:', err.message);
    usedPdfJs = false;
  }

  if (!usedPdfJs || paragraphs.length === 0) {
    const { PDFParse } = require('pdf-parse');
    let text = '';
    if (typeof PDFParse === 'function') {
      const parser = new PDFParse({ data: buffer });
      try {
        const result = await parser.getText();
        text = result && typeof result.text === 'string' ? result.text : (result || '');
      } finally {
        if (typeof parser.destroy === 'function') await parser.destroy();
      }
    } else {
      const pdfParse = require('pdf-parse');
      const parsed = await pdfParse(buffer);
      text = parsed.text || '';
      pageCount = parsed.numpages || 1;
    }

    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    lines.forEach((line, i) => {
      paragraphs.push({
        index: i,
        text: line,
        isHeading: classifySectionHeading(line) !== null,
        hyperlinks: []
      });
    });
  }

  const rawText = paragraphs.map((p) => p.text).join('\n');
  if (!rawText.trim()) {
    throw new Error('Could not extract readable text from this PDF. Make sure it is not a scanned image.');
  }

  const inlineUrls = rawText.match(/https?:\/\/[^\s)>,]+/g) ?? [];
  for (const url of inlineUrls) {
    allHyperlinks.push({ text: url, url });
  }

  const sections = detectSections(paragraphs);

  return {
    fileType: 'PDF',
    rawText,
    paragraphs,
    sections,
    hyperlinks: dedupeHyperlinks(allHyperlinks),
    styleMetadata: {
      fonts: Array.from(detectedFonts),
      fontSizesHalfPt: Array.from(detectedFontSizesHalfPt).sort((a, b) => a - b),
      fontCategory: detectedFontCategory,
      headerAlignment: detectedHeaderAlignment,
      usesLinkIcons,
      hasTables: false,
      paragraphCount: paragraphs.length,
      pageCountEstimate: pageCount
    }
  };
}

async function extractDocument(buffer, fileType) {
  return fileType === 'DOCX'
    ? extractDocxDocument(buffer)
    : extractPdfDocument(buffer);
}

module.exports = {
  classifySectionHeading,
  detectSections,
  extractDocxDocument,
  extractPdfDocument,
  extractDocument
};

