const PORTAL_NOISE_LINE_PATTERNS = [
  /^(apply\s+now|easy\s+apply|save\s+job|share\s+this\s+job|report\s+this\s+job|show\s+more|show\s+less|back\s+to\s+jobs|sign\s+in|sign\s+up|join\s+now|follow|see\s+who\s+you\s+know)$/i,
  /^(applicants?|over\s+\d+\s+applicants|be\s+among\s+the\s+first|reposted|promoted\s+by|matches\s+your\s+job\s+preferences)$/i,
  /^(cookie\s+policy|privacy\s+policy|terms\s+of\s+service|all\s+rights\s+reserved)$/i
];

const EEO_BOILERPLATE_REGEX =
  /(equal\s+opportunity\s+employer|without\s+regard\s+to\s+race,?\s+color,?\s+religion|reasonable\s+accommodations?\s+for\s+individuals\s+with\s+disabilities|affirmative\s+action\s+employer)/i;

function stripHtmlTags(raw = '') {
  return String(raw || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/?(?:p|div|li|br|h[1-6]|tr)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'");
}

function cleanJobDescription(raw = '') {
  const plain = /<[a-z][\s\S]*>/i.test(raw) ? stripHtmlTags(raw) : String(raw || '');
  const lines = plain.split(/\r?\n/);
  const kept = [];
  let removedNoiseLines = 0;

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (!line) {
      if (kept.length > 0 && kept[kept.length - 1] !== '') kept.push('');
      continue;
    }
    if (PORTAL_NOISE_LINE_PATTERNS.some((re) => re.test(line)) || EEO_BOILERPLATE_REGEX.test(line)) {
      removedNoiseLines++;
      continue;
    }
    kept.push(line);
  }

  return {
    cleanedText: kept.join('\n').trim(),
    removedNoiseLines
  };
}

const MONTH_MAP = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11
};

function parseDatePart(part) {
  const trimmed = String(part || '').trim().toLowerCase();
  if (/present|current|now/.test(trimmed)) return new Date();
  const monthYear = trimmed.match(/([a-z]+)\.?\s+(\d{4})/);
  if (monthYear) {
    const m = MONTH_MAP[monthYear[1]];
    const y = Number(monthYear[2]);
    if (m !== undefined && y >= 1980 && y <= 2035) return new Date(y, m, 1);
  }
  const yearOnly = trimmed.match(/\b((?:19|20)\d{2})\b/);
  if (yearOnly) {
    return new Date(Number(yearOnly[1]), 0, 1);
  }
  return null;
}

function estimateCandidateExperience(cv) {
  let totalFullTimeMonths = 0;
  let internshipCount = 0;

  for (const sec of cv?.sections || []) {
    const isExp =
      sec.canonicalType === 'EXPERIENCE' ||
      sec.canonicalType === 'INTERNSHIPS' ||
      /experience|employment|work/i.test(sec.heading || '');
    if (!isExp) continue;

    for (const entry of sec.entries || []) {
      const isIntern =
        sec.canonicalType === 'INTERNSHIPS' ||
        /\bintern(ship)?\b/i.test(`${entry.title || ''} ${entry.subtitle || ''}`);
      if (isIntern) {
        internshipCount++;
        continue;
      }

      if (!entry.dateRange) continue;
      const parts = entry.dateRange.split(/\s*[–—\-]\s*|\s+to\s+/i);
      if (parts.length >= 2) {
        const start = parseDatePart(parts[0]);
        const end = parseDatePart(parts[1]);
        if (start && end && end >= start) {
          const months =
            (end.getFullYear() - start.getFullYear()) * 12 +
            (end.getMonth() - start.getMonth()) +
            1;
          totalFullTimeMonths += Math.max(0, Math.min(months, 240));
        }
      }
    }
  }

  return {
    fullTimeYears: Math.round((totalFullTimeMonths / 12) * 10) / 10,
    totalFullTimeMonths,
    internshipCount
  };
}

const KNOWN_SKILLS = [
  'TypeScript', 'JavaScript', 'Python', 'Java', 'Go', 'Golang', 'Rust', 'C++', 'C#', 'Ruby', 'PHP', 'Swift', 'Kotlin',
  'React', 'Next.js', 'Vue', 'Angular', 'React Native', 'Flutter', 'Node.js', 'Express', 'NestJS', 'Django', 'Flask',
  'FastAPI', 'Spring Boot', '.NET', 'Ruby on Rails', 'Laravel',
  'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Prisma', 'GraphQL', 'SQL', 'Elasticsearch', 'Kafka',
  'Docker', 'Kubernetes', 'AWS', 'GCP', 'Azure', 'Terraform', 'CI/CD', 'Linux'
];

function escapeRegex(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasSkillInText(text, skill) {
  const escaped = escapeRegex(skill);
  const re = new RegExp(`(?:^|[^a-zA-Z0-9+#.])${escaped}(?:$|[^a-zA-Z0-9+#.])`, 'i');
  return re.test(text);
}

function runPreflightFitCheck(cv, rawJobDescription) {
  const { cleanedText, removedNoiseLines } = cleanJobDescription(rawJobDescription);
  const { fullTimeYears, internshipCount } = estimateCandidateExperience(cv);
  const warnings = [];

  const expMatches = [
    ...cleanedText.matchAll(
      /(?:minimum\s+of\s+|at\s+least\s+)?(\d{1,2})\s*(?:\+|plus)?\s*(?:-\s*\d{1,2}\s*)?years?\s+(?:of\s+)?(?:professional\s+|industry\s+|relevant\s+|hands[- ]on\s+|work\s+|software\s+)?experience/gi
    )
  ];
  const parsedYears = expMatches
    .map((m) => Number(m[1]))
    .filter((n) => !Number.isNaN(n) && n > 0 && n <= 20);
  const requiredYearsMin = parsedYears.length > 0 ? Math.max(...parsedYears) : null;

  if (requiredYearsMin !== null && requiredYearsMin >= 3 && fullTimeYears + 1.5 < requiredYearsMin) {
    const candDesc =
      fullTimeYears <= 0.2
        ? internshipCount > 0
          ? `Fresher (${internshipCount} internship${internshipCount > 1 ? 's' : ''})`
          : 'Fresher / 0 yrs full-time'
        : `~${fullTimeYears} yr${fullTimeYears === 1 ? '' : 's'} full-time${
            internshipCount > 0 ? ` + ${internshipCount} internship${internshipCount > 1 ? 's' : ''}` : ''
          }`;
    warnings.push({
      severity: 'high',
      title: `Experience gap: Job asks for ${requiredYearsMin}+ years`,
      detail: `Your saved Master CV reflects ${candDesc}. Tailoring will NOT fabricate extra years of experience.`
    });
  }

  const jdSkills = KNOWN_SKILLS.filter((s) => hasSkillInText(cleanedText, s));
  const cvTextBlob = [
    cv?.header?.subtitle || '',
    ...(cv?.sections || []).flatMap((s) => [
      s.text || '',
      ...(s.skillLines || []).map((sl) => `${sl.category || ''} ${sl.items || ''}`),
      ...(s.entries || []).flatMap((e) => [e.title || '', e.subtitle || '', ...(e.bullets || [])])
    ])
  ].join(' ');
  const matchedSkills = jdSkills.filter((s) => hasSkillInText(cvTextBlob, s));

  if (jdSkills.length >= 4 && matchedSkills.length / jdSkills.length < 0.25) {
    const missingSample = jdSkills
      .filter((s) => !matchedSkills.includes(s))
      .slice(0, 5)
      .join(', ');
    warnings.push({
      severity: 'high',
      title: `Low tech-stack overlap (${matchedSkills.length}/${jdSkills.length} core skills matched)`,
      detail: `The role heavily focuses on ${missingSample}, which do not appear in your Master CV.`
    });
  }

  if (/\b(active\s+security\s+clearance|top\s+secret\s+clearance|u\.?s\.?\s+citizen(ship)?\s+required)\b/i.test(cleanedText)) {
    warnings.push({
      severity: 'high',
      title: 'Citizenship or security clearance requirement detected',
      detail: 'This job posting mentions citizenship or security clearance as a requirement.'
    });
  }

  if (/\bphd\s+(is\s+)?required\b|\bdoctorate\s+required\b/i.test(cleanedText) && !/\bph\.?d\b/i.test(cvTextBlob)) {
    warnings.push({
      severity: 'medium',
      title: 'PhD / Doctorate requirement detected',
      detail: 'The posting states a PhD is required, which is not listed in your Education section.'
    });
  }

  return {
    cleanedJobDescription: cleanedText,
    removedNoiseLines,
    candidateFullTimeYears: fullTimeYears,
    internshipCount,
    requiredYearsMin,
    jdSkills,
    matchedSkills,
    warnings,
    hasMajorIssues: warnings.some((w) => w.severity === 'high')
  };
}

module.exports = {
  cleanJobDescription,
  estimateCandidateExperience,
  runPreflightFitCheck
};

