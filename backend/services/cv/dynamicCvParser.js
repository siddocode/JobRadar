const { classifySectionHeading } = require('./cvExtractor');
const { estimateCandidateExperience } = require('./fitCheck');

function isRawUrlText(text) {
  if (!text) return true;
  const t = String(text).trim();
  return !t || /^https?:\/\//i.test(t) || /^www\./i.test(t) || /^mailto:/i.test(t) || /^tel:/i.test(t);
}

function isIconGarbage(line) {
  const stripped = String(line || '').replace(/[|•·\s\-–—/]/g, '');
  if (!stripped) return true;
  const alnumCount = (stripped.match(/[a-zA-Z0-9]/g) ?? []).length;
  return alnumCount === 0 || (stripped.length <= 6 && alnumCount <= 1);
}

function cleanIconArtifacts(line) {
  return String(line || '')
    .replace(/\s+[#§µ¶†‡¤¦¬¨¯´¸ïðñòóôõö÷øùúûüýþÿ»«\uE000-\uF8FF]+(?:\s+[0-9#§µ¶†‡¤¦¬¨¯´¸ï»«\uE000-\uF8FF]{1,2})*\s*$/g, '')
    .replace(/[#§µ¶†‡¤¦¬¨¯´¸\uE000-\uF8FF]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function classifyLink(url, label, isProjectEntry = false) {
  const trimmed = String(url || '').trim();
  const usableLabel =
    label && !isIconGarbage(label) && !isRawUrlText(label) && label.trim().length <= 32
      ? label.trim()
      : '';

  if (/^mailto:/i.test(trimmed)) {
    const email = trimmed.replace(/^mailto:/i, '').trim();
    return { label: email, url: trimmed, type: 'email' };
  }
  if (/^tel:/i.test(trimmed)) {
    const phone = trimmed.replace(/^tel:/i, '').trim();
    return { label: phone, url: trimmed, type: 'phone' };
  }
  if (/linkedin\.com/i.test(trimmed)) {
    return { label: usableLabel || 'LinkedIn', url: trimmed, type: 'linkedin' };
  }
  if (/github\.com/i.test(trimmed)) {
    return { label: usableLabel || 'GitHub', url: trimmed, type: 'github' };
  }
  if (/vercel\.app|netlify\.app|render\.com|herokuapp\.com|railway\.app|fly\.dev|pages\.dev|web\.app/i.test(trimmed)) {
    return { label: usableLabel || 'Live', url: trimmed, type: 'live' };
  }
  if (isProjectEntry) {
    return { label: usableLabel || 'Live', url: trimmed, type: 'live' };
  }
  return {
    label: usableLabel || trimmed.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''),
    url: trimmed,
    type: 'portfolio'
  };
}

const DATE_RANGE_REGEX =
  /((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}\s*[–—\-to]+\s*(?:Present|Current|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4})|\b(?:19|20)\d{2}\s*[–—\-]\s*(?:Present|Current|(?:19|20)\d{2})\b)/i;

function extractDateRange(line) {
  const match = String(line || '').match(DATE_RANGE_REGEX);
  if (!match) return { textWithoutDate: String(line || '').trim(), dateRange: '' };
  const dateRange = match[0].trim();
  const textWithoutDate = line.replace(match[0], '').replace(/[\s|–—\-]+$/, '').trim();
  return { textWithoutDate, dateRange };
}

function isBulletLine(line) {
  return /^[•\-*▪◦‣●○■□]\s*/.test(String(line || '').trim());
}

function stripBullet(line) {
  return String(line || '').replace(/^[•\-*▪◦‣●○■□]\s*/, '').trim();
}

function parseSectionEntries(paragraphs, canonicalType) {
  const entries = [];
  let current = null;
  let lastWasBullet = false;

  for (const p of paragraphs) {
    const rawLine = cleanIconArtifacts(p.text);
    if (!rawLine || isIconGarbage(rawLine)) {
      if (current && p.hyperlinks?.length > 0) {
        current.links.push(...p.hyperlinks.map((h) => classifyLink(h.url, h.text, canonicalType === 'PROJECTS')));
      }
      continue;
    }

    const bullet = isBulletLine(rawLine);
    const { textWithoutDate, dateRange } = extractDateRange(rawLine);
    const hasLinks = (p.hyperlinks?.length || 0) > 0;

    if (bullet) {
      if (!current) {
        current = {
          id: `entry-${entries.length + 1}`,
          title: '',
          subtitle: '',
          dateRange: '',
          links: [],
          bullets: []
        };
      }
      current.bullets.push(stripBullet(rawLine));
      if (hasLinks) {
        current.links.push(...p.hyperlinks.map((h) => classifyLink(h.url, h.text, canonicalType === 'PROJECTS')));
      }
      lastWasBullet = true;
      continue;
    }

    const startsLower = /^[a-z(]/.test(rawLine);
    const looksLikeContinuation =
      lastWasBullet &&
      current &&
      current.bullets.length > 0 &&
      !dateRange &&
      !hasLinks &&
      (startsLower ||
        rawLine.endsWith('.') ||
        rawLine.split(' ').length <= 5 ||
        /^(and|or|with|using|via|for|in|on|to|of)\b/i.test(rawLine));

    if (looksLikeContinuation && current) {
      const lastIdx = current.bullets.length - 1;
      current.bullets[lastIdx] = `${current.bullets[lastIdx]} ${rawLine}`.replace(/\s+/g, ' ').trim();
      continue;
    }

    if (current) entries.push(current);

    let title = textWithoutDate;
    let subtitle = '';
    const sepMatch = textWithoutDate.match(/^([^|–—]+?)\s*(?:\||–|—|,)\s*(.+)$/);
    if (sepMatch && ['EXPERIENCE', 'INTERNSHIPS', 'EDUCATION', 'PROJECTS'].includes(canonicalType)) {
      title = sepMatch[1].trim();
      subtitle = sepMatch[2].trim();
    }

    current = {
      id: `entry-${entries.length + 1}`,
      title,
      subtitle,
      dateRange,
      links: (p.hyperlinks || []).map((h) => classifyLink(h.url, h.text, canonicalType === 'PROJECTS')),
      bullets: []
    };
    lastWasBullet = false;
  }

  if (current) entries.push(current);
  return entries;
}

function buildDynamicCvFromExtraction(extraction, sourceFileName) {
  const paragraphs = extraction.paragraphs || [];
  const warnings = [];

  const headerParagraphs = [];
  const sectionBuckets = [];
  let currentBucket = null;

  for (const p of paragraphs) {
    const cleaned = cleanIconArtifacts(p.text);
    const detected = classifySectionHeading(cleaned);
    if (detected && detected !== 'HEADER') {
      currentBucket = {
        heading: cleaned,
        canonicalType: detected,
        paragraphs: []
      };
      sectionBuckets.push(currentBucket);
    } else if (!currentBucket) {
      headerParagraphs.push(p);
    } else {
      currentBucket.paragraphs.push(p);
    }
  }

  const headerLinksRaw = [];
  for (const hp of headerParagraphs) {
    if (hp.hyperlinks?.length) headerLinksRaw.push(...hp.hyperlinks);
  }
  const attachedUrls = new Set(
    sectionBuckets.flatMap((b) => b.paragraphs.flatMap((p) => (p.hyperlinks || []).map((h) => h.url.toLowerCase())))
  );
  for (const h of extraction.hyperlinks || []) {
    if (!attachedUrls.has(h.url.toLowerCase()) && !headerLinksRaw.some((x) => x.url.toLowerCase() === h.url.toLowerCase())) {
      headerLinksRaw.push(h);
    }
  }

  const headerLinks = headerLinksRaw.map((h) => classifyLink(h.url, h.text));
  const mailtoLink = headerLinks.find((l) => l.type === 'email');
  const rawHeaderText = headerParagraphs.map((p) => p.text).join('\n');
  const emailFromText = rawHeaderText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/)?.[0] ?? '';
  const email = mailtoLink?.label || emailFromText;

  const phoneFromText =
    rawHeaderText.match(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{3,4}[\s.-]?\d{3,4}/)?.[0]?.trim() ?? '';
  const telLink = headerLinks.find((l) => l.type === 'phone');
  const phone = telLink?.label || phoneFromText;

  const cleanHeaderLines = headerParagraphs
    .map((p) => cleanIconArtifacts(p.text))
    .filter((l) => l && !isIconGarbage(l));

  const fullName =
    cleanHeaderLines.find(
      (l) => !l.includes('@') && !/https?:\/\//i.test(l) && !/^\+?\d/.test(l) && l.length <= 60
    ) ?? '';

  const subtitle =
    cleanHeaderLines.find(
      (l) =>
        l !== fullName &&
        !l.includes('@') &&
        !/https?:\/\//i.test(l) &&
        !isIconGarbage(l) &&
        l.length <= 100
    ) ?? '';

  if (!fullName) warnings.push('Could not auto-detect Full Name — please confirm.');
  if (!email) warnings.push('No email detected — add one if needed.');

  const sections = sectionBuckets.map((bucket, idx) => {
    const id = `sec-${idx + 1}-${bucket.canonicalType.toLowerCase()}`;

    if (bucket.canonicalType === 'SUMMARY') {
      return {
        id,
        heading: bucket.heading,
        canonicalType: bucket.canonicalType,
        layoutType: 'text',
        text: bucket.paragraphs
          .map((p) => cleanIconArtifacts(p.text))
          .filter((l) => l && !isIconGarbage(l))
          .join(' '),
        entries: [],
        skillLines: []
      };
    }

    if (bucket.canonicalType === 'SKILLS') {
      const skillLines = [];
      for (const p of bucket.paragraphs) {
        const line = stripBullet(cleanIconArtifacts(p.text));
        if (!line || isIconGarbage(line)) continue;
        const colonIdx = line.indexOf(':');
        if (colonIdx > 0 && colonIdx < 35) {
          skillLines.push({
            category: line.slice(0, colonIdx).trim(),
            items: line.slice(colonIdx + 1).trim()
          });
        } else if (skillLines.length > 0) {
          skillLines[skillLines.length - 1].items = `${skillLines[skillLines.length - 1].items}, ${line}`.replace(/,\s*,/g, ',');
        } else {
          skillLines.push({ category: 'Skills', items: line });
        }
      }
      return {
        id,
        heading: bucket.heading,
        canonicalType: bucket.canonicalType,
        layoutType: 'skills',
        text: '',
        entries: [],
        skillLines
      };
    }

    return {
      id,
      heading: bucket.heading,
      canonicalType: bucket.canonicalType,
      layoutType: 'entries',
      text: '',
      entries: parseSectionEntries(bucket.paragraphs, bucket.canonicalType),
      skillLines: []
    };
  });

  const styleMeta = extraction.styleMetadata || {};
  const detectedFontCategory =
    styleMeta.fontCategory ??
    ((styleMeta.fonts || []).some((f) => /sans|calibri|arial|inter|roboto|helvetica/i.test(f))
      ? 'modern-sans'
      : 'latex-serif');

  const resolvedFontFamily =
    detectedFontCategory === 'modern-sans' ? 'Liberation Sans' : 'Liberation Serif';

  return {
    sourceFileName: sourceFileName || 'Resume',
    sourceFileType: extraction.fileType || 'PDF',
    styleProfile: {
      fontFamily: styleMeta.fonts?.[0] || resolvedFontFamily,
      fontCategory: detectedFontCategory,
      headerAlignment: styleMeta.headerAlignment ?? 'center',
      accentColor: '111827',
      linkDisplay: styleMeta.usesLinkIcons !== false ? 'icons' : 'labels',
      targetPageCount: Math.max(1, Math.min(5, styleMeta.pageCountEstimate || 1)),
      density: 'compact'
    },
    header: {
      fullName,
      subtitle,
      email,
      phone,
      location: '',
      links: headerLinks.filter((l) => l.type !== 'email' && l.type !== 'phone')
    },
    sections,
    warnings
  };
}

/**
 * Derives a clean, JobRadar-compatible candidateProfile from a DynamicCv
 * so Job Eligibility Matching, Eligible-Only Filtering, and Autopilot stay
 * 100% synchronized with the Master CV as the single source of truth.
 */
function deriveCandidateProfileFromDynamicCv(dynamicCv, rawText = '', existingProfile = null) {
  const header = dynamicCv?.header || {};
  const sections = Array.isArray(dynamicCv?.sections) ? dynamicCv.sections : [];

  // Flatten skills from all SKILLS sections
  const skillsSet = new Set();
  for (const sec of sections) {
    if (sec.layoutType === 'skills' || sec.canonicalType === 'SKILLS') {
      for (const sl of sec.skillLines || []) {
        const tokens = String(sl.items || '')
          .split(/[,|•·;]+/)
          .map((s) => s.trim())
          .filter((s) => s.length >= 2 && s.length <= 42);
        tokens.forEach((t) => skillsSet.add(t));
      }
    }
  }
  const skills = Array.from(skillsSet);

  // Extract experience & projects & education cleanly
  const experience = [];
  const projects = [];
  const educationEntries = [];

  for (const sec of sections) {
    if (sec.canonicalType === 'EXPERIENCE' || sec.canonicalType === 'INTERNSHIPS') {
      for (const e of sec.entries || []) {
        experience.push({
          role: e.title || 'Software Engineer',
          company: e.subtitle || '',
          location: '',
          duration: e.dateRange || '',
          bullets: Array.isArray(e.bullets) ? e.bullets : []
        });
      }
    } else if (sec.canonicalType === 'PROJECTS') {
      for (const e of sec.entries || []) {
        projects.push({
          name: e.title || '',
          tagline: e.subtitle || '',
          techStack: '',
          bullets: Array.isArray(e.bullets) ? e.bullets : []
        });
      }
    } else if (sec.canonicalType === 'EDUCATION') {
      for (const e of sec.entries || []) {
        educationEntries.push({
          institution: e.title || '',
          degree: e.subtitle || '',
          year: e.dateRange || '',
          details: (e.bullets || []).join(' • ')
        });
      }
    }
  }

  // Accurate experience estimation from actual date ranges (internships excluded from full-time years)
  const { fullTimeYears, totalFullTimeMonths } = estimateCandidateExperience(dynamicCv);
  const yrs = Math.floor(totalFullTimeMonths / 12);
  const mos = totalFullTimeMonths % 12;
  const isFresher = totalFullTimeMonths === 0;

  let experienceDisplay = 'Fresher (0 Exp)';
  if (totalFullTimeMonths > 0 && totalFullTimeMonths < 12) {
    experienceDisplay = `${totalFullTimeMonths} Month${totalFullTimeMonths === 1 ? '' : 's'}`;
  } else if (totalFullTimeMonths >= 12) {
    experienceDisplay = mos === 0
      ? `${yrs} Year${yrs === 1 ? '' : 's'}`
      : `${yrs} Yr${yrs > 1 ? 's' : ''} ${mos} Mos`;
  }

  let seniorityLevel = 'Fresher / Early Career (0 Exp)';
  if (totalFullTimeMonths > 0 && totalFullTimeMonths < 12) {
    seniorityLevel = `Early Career (< 1 Year, ${totalFullTimeMonths} Months)`;
  } else if (totalFullTimeMonths >= 12 && totalFullTimeMonths < 24) {
    seniorityLevel = 'Junior Developer (1 - 2 Years)';
  } else if (totalFullTimeMonths >= 24 && totalFullTimeMonths < 48) {
    seniorityLevel = 'Mid-Level Professional (2 - 4 Years)';
  } else if (totalFullTimeMonths >= 48 && totalFullTimeMonths < 84) {
    seniorityLevel = 'Senior Professional (4 - 7 Years)';
  } else if (totalFullTimeMonths >= 84) {
    seniorityLevel = 'Lead / Principal Engineer (7+ Years)';
  }

  // Detect country / city from header or rawText (preserve user preferences if already set)
  const searchBlob = `${header.location || ''} ${rawText || ''} ${educationEntries.map((e) => e.institution).join(' ')}`;
  let detectedCountry = existingProfile?.country && existingProfile.country !== 'Unspecified'
    ? existingProfile.country
    : 'India';
  let detectedCity = existingProfile?.city || '';

  const cityMatch = searchBlob.match(/\b(Bengaluru|Bangalore|Hyderabad|Pune|Mumbai|Noida|Gurugram|Gurgaon|New Delhi|Delhi|Chennai|Kolkata|Ahmedabad|Kochi|Jaipur|Indore|Chandigarh|San Francisco|Seattle|New York|Austin|London|Toronto|Berlin|Singapore)\b/i);
  if (cityMatch && !detectedCity) {
    detectedCity = cityMatch[1];
  }
  if (!existingProfile?.country || existingProfile.country === 'Unspecified') {
    if (/\b(India|IIT|NIT|IIIT|BITS|Bengaluru|Bangalore|Hyderabad|Noida|Gurugram|Gurgaon|Pune|Mumbai|Chennai|Kolkata|\+91)\b/i.test(searchBlob)) {
      detectedCountry = 'India';
    } else if (/\b(United States|USA|San Francisco|Seattle|New York|Austin)\b/i.test(searchBlob)) {
      detectedCountry = 'United States';
    } else if (/\b(United Kingdom|London)\b/i.test(searchBlob)) {
      detectedCountry = 'United Kingdom';
    } else if (/\b(Canada|Toronto|Vancouver)\b/i.test(searchBlob)) {
      detectedCountry = 'Canada';
    }
  }

  const githubLink = (header.links || []).find((l) => l.type === 'github' || /github\.com/i.test(l.url));
  const linkedinLink = (header.links || []).find((l) => l.type === 'linkedin' || /linkedin\.com/i.test(l.url));
  const portfolioLink = (header.links || []).find((l) => l.type === 'portfolio');

  const firstEdu = educationEntries[0];
  const educationSummary = firstEdu
    ? [firstEdu.degree, firstEdu.institution].filter(Boolean).join(' — ')
    : (existingProfile?.education || '');

  return {
    ...(existingProfile || {}),
    name: header.fullName || existingProfile?.name || '',
    email: header.email || existingProfile?.email || '',
    phone: header.phone || existingProfile?.phone || '',
    headline: header.subtitle || existingProfile?.headline || (experience[0]?.role || 'Software Engineer'),
    github: githubLink?.url || existingProfile?.github || '',
    linkedin: linkedinLink?.url || existingProfile?.linkedin || '',
    portfolio: portfolioLink?.url || existingProfile?.portfolio || '',
    country: detectedCountry,
    city: detectedCity || existingProfile?.city || 'Bengaluru',
    isIndiaResident: detectedCountry.toLowerCase() === 'india',
    hasUSWorkAuth: Boolean(existingProfile?.hasUSWorkAuth || detectedCountry.toLowerCase() === 'united states'),
    totalYearsExperience: yrs,
    experienceMonths: mos,
    totalExperienceMonths: totalFullTimeMonths,
    experienceDisplay,
    isFresher,
    seniorityLevel,
    education: educationSummary,
    skills,
    skillsCount: skills.length,
    experience,
    projects,
    educationEntries,
    rawCvText: rawText || existingProfile?.rawCvText || '',
    sourceType: (dynamicCv?.sourceFileType || 'PDF').toLowerCase(),
    sourceName: dynamicCv?.sourceFileName || 'Master CV',
    hasMasterCv: true,
    updatedAt: new Date().toISOString()
  };
}

module.exports = {
  isIconGarbage,
  cleanIconArtifacts,
  classifyLink,
  buildDynamicCvFromExtraction,
  deriveCandidateProfileFromDynamicCv
};

