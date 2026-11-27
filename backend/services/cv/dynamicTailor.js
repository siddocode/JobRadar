const { cleanJobDescription } = require('./fitCheck');
const { isAiConfigured, generateStructuredJson } = require('./aiProvider');

const ATS_KEYWORD_CATALOG = [
  { label: 'TypeScript', aliases: ['typescript', 'ts'] },
  { label: 'JavaScript', aliases: ['javascript', 'es6', 'ecmascript'] },
  { label: 'Python', aliases: ['python'] },
  { label: 'Go', aliases: ['golang', 'go'] },
  { label: 'Java', aliases: ['java'] },
  { label: 'C++', aliases: ['c++', 'cpp'] },
  { label: 'C#', aliases: ['c#', 'csharp'] },
  { label: 'Rust', aliases: ['rust'] },
  { label: 'SQL', aliases: ['sql'] },
  { label: 'HTML/CSS', aliases: ['html', 'html5', 'css', 'css3'] },
  { label: 'React', aliases: ['react', 'reactjs', 'react.js'] },
  { label: 'Next.js', aliases: ['next.js', 'nextjs'] },
  { label: 'React Native', aliases: ['react native'] },
  { label: 'Vue.js', aliases: ['vue', 'vue.js', 'vuejs'] },
  { label: 'Angular', aliases: ['angular'] },
  { label: 'TailwindCSS', aliases: ['tailwind', 'tailwindcss'] },
  { label: 'Redux', aliases: ['redux'] },
  { label: 'TanStack Query', aliases: ['tanstack query', 'react query'] },
  { label: 'SSR', aliases: ['ssr', 'server-side rendering', 'server side rendering'] },
  { label: 'Responsive Design', aliases: ['responsive design', 'mobile-first'] },
  { label: 'Accessibility', aliases: ['accessibility', 'a11y', 'wcag'] },
  { label: 'Node.js', aliases: ['node.js', 'nodejs', 'node'] },
  { label: 'Express', aliases: ['express', 'express.js', 'expressjs'] },
  { label: 'NestJS', aliases: ['nestjs', 'nest.js'] },
  { label: 'FastAPI', aliases: ['fastapi'] },
  { label: 'Django', aliases: ['django'] },
  { label: 'Spring Boot', aliases: ['spring boot', 'springboot'] },
  { label: 'RESTful APIs', aliases: ['rest', 'rest api', 'rest apis', 'restful', 'restful api', 'restful apis'] },
  { label: 'GraphQL', aliases: ['graphql'] },
  { label: 'WebSockets', aliases: ['websocket', 'websockets', 'socket.io'] },
  { label: 'Server-Sent Events', aliases: ['sse', 'server-sent events'] },
  { label: 'Microservices', aliases: ['microservices', 'microservice'] },
  { label: 'System Design', aliases: ['system design', 'distributed systems', 'scalability'] },
  { label: 'Authentication', aliases: ['authentication', 'oauth', 'oauth2', 'jwt', 'rbac', 'sso'] },
  { label: 'Rate Limiting', aliases: ['rate limiting', 'rate-limit', 'throttling'] },
  { label: 'PostgreSQL', aliases: ['postgresql', 'postgres'] },
  { label: 'MongoDB', aliases: ['mongodb', 'mongo'] },
  { label: 'MySQL', aliases: ['mysql'] },
  { label: 'Redis', aliases: ['redis', 'caching'] },
  { label: 'Prisma', aliases: ['prisma'] },
  { label: 'Supabase', aliases: ['supabase'] },
  { label: 'Firebase', aliases: ['firebase'] },
  { label: 'Elasticsearch', aliases: ['elasticsearch'] },
  { label: 'Kafka', aliases: ['kafka', 'message queue', 'rabbitmq'] },
  { label: 'AWS', aliases: ['aws', 'amazon web services', 'ec2', 's3', 'lambda'] },
  { label: 'GCP', aliases: ['gcp', 'google cloud'] },
  { label: 'Azure', aliases: ['azure'] },
  { label: 'Docker', aliases: ['docker', 'containerization', 'containers'] },
  { label: 'Kubernetes', aliases: ['kubernetes', 'k8s'] },
  { label: 'CI/CD', aliases: ['ci/cd', 'cicd', 'github actions', 'continuous integration'] },
  { label: 'Terraform', aliases: ['terraform', 'infrastructure as code'] },
  { label: 'Linux', aliases: ['linux', 'unix', 'bash'] },
  { label: 'Git', aliases: ['git', 'github', 'gitlab'] },
  { label: 'Vercel', aliases: ['vercel'] },
  { label: 'Testing', aliases: ['unit testing', 'integration testing', 'jest', 'vitest', 'cypress', 'playwright', 'tdd'] },
  { label: 'Observability', aliases: ['observability', 'monitoring', 'logging', 'datadog', 'prometheus', 'sentry'] },
  { label: 'AI / LLMs', aliases: ['llm', 'llms', 'generative ai', 'genai', 'openai', 'gemini', 'rag', 'ai applications'] },
  { label: 'Machine Learning', aliases: ['machine learning', 'deep learning', 'pytorch', 'tensorflow'] },
  { label: 'Data Analysis', aliases: ['data analysis', 'analytics', 'quantitative', 'qualitative', 'sql analytics'] },
  { label: 'Product Research', aliases: ['user research', 'usability', 'user interviews', 'product research'] },
  { label: 'Agile / Scrum', aliases: ['agile', 'scrum', 'kanban', 'sprint'] },
  { label: 'Performance Optimization', aliases: ['performance optimization', 'latency', 'throughput', 'web vitals'] },
  { label: 'Security', aliases: ['security', 'encryption', 'owasp', 'sha-256'] },
  { label: 'Zod', aliases: ['zod', 'schema validation'] }
];

function escapeRegex(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function textContainsTerm(haystackLower, term) {
  const t = String(term || '').trim().toLowerCase();
  if (!t) return false;
  if (/^[a-z0-9]+$/.test(t) && t.length <= 3) {
    return new RegExp(`\\b${escapeRegex(t)}\\b`, 'i').test(haystackLower);
  }
  return new RegExp(`(?:^|[^a-z0-9])${escapeRegex(t)}(?:$|[^a-z0-9])`, 'i').test(haystackLower);
}

function flattenCvText(cv) {
  const parts = [cv?.header?.fullName || '', cv?.header?.subtitle || ''];
  for (const sec of cv?.sections || []) {
    parts.push(sec.heading || '', sec.text || '');
    for (const sl of sec.skillLines || []) {
      parts.push(sl.category || '', sl.items || '');
    }
    for (const e of sec.entries || []) {
      parts.push(e.title || '', e.subtitle || '', ...(e.bullets || []));
    }
  }
  return parts.join('\n').toLowerCase();
}

function extractJdKeywords(cleanedJd, aiCoreSkills = []) {
  const lowerJd = String(cleanedJd || '').toLowerCase();
  const found = [];
  const seenLower = new Set();

  const pushUnique = (label) => {
    const clean = String(label || '').trim();
    if (!clean || clean.length > 36) return;
    const key = clean.toLowerCase();
    if (seenLower.has(key)) return;
    seenLower.add(key);
    found.push(clean);
  };

  for (const skill of aiCoreSkills || []) {
    pushUnique(skill);
  }

  for (const item of ATS_KEYWORD_CATALOG) {
    if (item.aliases.some((alias) => textContainsTerm(lowerJd, alias))) {
      pushUnique(item.label);
    }
  }

  return found.slice(0, 24);
}

function computeAtsCoverage(originalCv, tailoredCv, jdKeywords) {
  if (!jdKeywords || jdKeywords.length === 0) {
    return {
      beforeScore: 100,
      afterScore: 100,
      matchedKeywords: [],
      missingKeywords: [],
      totalJdKeywords: 0
    };
  }

  const origText = flattenCvText(originalCv);
  const tailText = flattenCvText(tailoredCv);

  const matchesKeyword = (text, kw) => {
    if (textContainsTerm(text, kw)) return true;
    const cat = ATS_KEYWORD_CATALOG.find((c) => c.label.toLowerCase() === kw.toLowerCase());
    if (cat && cat.aliases.some((a) => textContainsTerm(text, a))) return true;
    return false;
  };

  let beforeHits = 0;
  const matchedKeywords = [];
  const missingKeywords = [];

  for (const kw of jdKeywords) {
    if (matchesKeyword(origText, kw)) beforeHits++;
    if (matchesKeyword(tailText, kw)) {
      matchedKeywords.push(kw);
    } else {
      missingKeywords.push(kw);
    }
  }

  const beforeScore = Math.round((beforeHits / jdKeywords.length) * 100);
  const afterScore = Math.round((matchedKeywords.length / jdKeywords.length) * 100);

  return {
    beforeScore,
    afterScore,
    matchedKeywords,
    missingKeywords,
    totalJdKeywords: jdKeywords.length
  };
}

function scoreTextRelevance(text, jdKeywords) {
  const lower = String(text || '').toLowerCase();
  let score = 0;
  for (const kw of jdKeywords) {
    if (textContainsTerm(lower, kw)) score += 2;
    else {
      const cat = ATS_KEYWORD_CATALOG.find((c) => c.label.toLowerCase() === kw.toLowerCase());
      if (cat && cat.aliases.some((a) => textContainsTerm(lower, a))) score += 1;
    }
  }
  return score;
}

function deterministicDynamicTailor(cv, company, jobTitle, cleanedJd) {
  const jdKeywords = extractJdKeywords(cleanedJd);

  const bulletLines = cleanedJd
    .split('\n')
    .map((l) => l.replace(/^[•\-*▪◦]\s*/, '').trim())
    .filter((l) => l.length >= 15 && l.length <= 180)
    .slice(0, 6);

  const changesSummary = [];

  const tailoredSections = (cv.sections || []).map((sec) => {
    if (sec.layoutType === 'skills') {
      return {
        ...sec,
        skillLines: (sec.skillLines || []).map((sl) => {
          const items = String(sl.items || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .sort((a, b) => scoreTextRelevance(b, jdKeywords) - scoreTextRelevance(a, jdKeywords));
          return { ...sl, items: items.join(', ') };
        })
      };
    }

    if (sec.layoutType === 'entries') {
      const updatedEntries = (sec.entries || []).map((entry) => {
        if (!entry.bullets || entry.bullets.length <= 1) return entry;
        const metaBullets = entry.bullets.filter((b) =>
          /^(tech\s*stack|tools|stack|cgpa|gpa|coursework):/i.test(b.trim())
        );
        const impactBullets = entry.bullets.filter(
          (b) => !/^(tech\s*stack|tools|stack|cgpa|gpa|coursework):/i.test(b.trim())
        );
        const sortedImpact = [...impactBullets].sort(
          (a, b) => scoreTextRelevance(b, jdKeywords) - scoreTextRelevance(a, jdKeywords)
        );
        return { ...entry, bullets: [...sortedImpact, ...metaBullets] };
      });

      if (sec.canonicalType === 'PROJECTS' && updatedEntries.length > 1) {
        const sortedProjects = [...updatedEntries].sort((a, b) => {
          const aScore = scoreTextRelevance(`${a.title} ${a.subtitle} ${(a.bullets || []).join(' ')}`, jdKeywords);
          const bScore = scoreTextRelevance(`${b.title} ${b.subtitle} ${(b.bullets || []).join(' ')}`, jdKeywords);
          return bScore - aScore;
        });
        if (sortedProjects[0]?.id !== updatedEntries[0]?.id) {
          changesSummary.push({
            section: sec.heading,
            summary: `Promoted "${sortedProjects[0].title}" to the top based on highest keyword match with this role.`
          });
        }
        return { ...sec, entries: sortedProjects };
      }

      return { ...sec, entries: updatedEntries };
    }

    return sec;
  });

  const tailoredCv = {
    ...cv,
    sections: tailoredSections
  };

  const atsReport = computeAtsCoverage(cv, tailoredCv, jdKeywords);

  changesSummary.unshift({
    section: 'Skills & ATS Keywords',
    summary:
      atsReport.matchedKeywords.length > 0
        ? `Prioritized ${atsReport.matchedKeywords.length} verified skills matching the job description (${atsReport.matchedKeywords.slice(0, 6).join(', ')}).`
        : 'Preserved your verified CV structure and bullet ordering.'
  });

  return {
    detectedCompany: company || 'Target Company',
    detectedJobTitle: jobTitle || 'Target Role',
    extractedRequirements: {
      mustHave: bulletLines,
      coreSkills: jdKeywords.slice(0, 12),
      niceToHave: []
    },
    tailoredCv,
    changesSummary,
    matchedKeywords: atsReport.matchedKeywords,
    atsReport
  };
}

async function tailorDynamicCv({ cv, company = '', jobTitle = '', jobDescription = '' }) {
  const { cleanedText } = cleanJobDescription(jobDescription);
  if (!isAiConfigured()) {
    return {
      output: deterministicDynamicTailor(cv, company, jobTitle, cleanedText),
      usedAI: false
    };
  }

  try {
    const rawOutput = await generateStructuredJson({
      systemInstruction: `You are a Senior Technical Hiring Manager and ATS Optimization Expert.
Return a JSON object with exact keys:
{
  "detectedCompany": string,
  "detectedJobTitle": string,
  "extractedRequirements": { "mustHave": string[], "coreSkills": string[], "niceToHave": string[] },
  "tailoredCv": <same DynamicCv JSON structure as candidateCv>,
  "changesSummary": Array<{ "section": string, "summary": string }>,
  "matchedKeywords": string[]
}

RULES:
1. KEEP THE EXACT SAME sections array order, section IDs, section headings, and layoutType.
2. NEVER modify header.fullName, header.email, header.phone, header.links, entry titles, entry subtitles, company names, institution names, degree names, dates, or project URLs/links.
3. NEVER invent fake experience, fake years, fake metrics, or fake technologies not supported by candidateCv.
4. Mirror the JD's exact verified terminology where the candidate genuinely has that skill/experience.
5. Within each Experience/Project entry, put the MOST JD-relevant impact bullet FIRST (keep any "Tech Stack:" bullet LAST). In PROJECTS only, you may reorder entries so the most relevant project appears first. Keep EXPERIENCE and EDUCATION in original chronological order.
6. Start bullets with strong action verbs + verified JD tech + concrete outcome. Keep every bullet within ±10% of its original character count and keep the exact same number of bullets per entry so the 1-page layout NEVER overflows.
7. Reorder verified skills in SKILLS sections so JD-matching skills appear first.`,
      userPrompt: JSON.stringify({
        targetJob: {
          company,
          jobTitle,
          jobDescription: cleanedText.slice(0, 10000)
        },
        candidateCv: cv
      }),
      temperature: 0.25
    });

    if (!rawOutput?.tailoredCv || !Array.isArray(rawOutput.tailoredCv.sections)) {
      throw new Error('Invalid AI tailoredCv structure');
    }

    // Hard safety lock: guarantee header, styleProfile, and all entry metadata/links are never altered by AI
    rawOutput.tailoredCv.header = cv.header;
    rawOutput.tailoredCv.sourceFileName = cv.sourceFileName;
    rawOutput.tailoredCv.sourceFileType = cv.sourceFileType;
    rawOutput.tailoredCv.styleProfile = cv.styleProfile;
    rawOutput.tailoredCv.sections = rawOutput.tailoredCv.sections.map((sec, sIdx) => {
      const origSec = (cv.sections || []).find((s) => s.id === sec.id) ?? (cv.sections || [])[sIdx];
      if (!origSec || sec.layoutType !== 'entries') return sec;
      return {
        ...sec,
        entries: (sec.entries || []).map((entry, eIdx) => {
          const origEntry =
            (origSec.entries || []).find((e) => e.id === entry.id) ??
            (origSec.entries || [])[eIdx];
          if (!origEntry) return entry;
          return {
            ...entry,
            id: origEntry.id,
            title: origEntry.title,
            subtitle: origEntry.subtitle,
            dateRange: origEntry.dateRange,
            links: origEntry.links
          };
        })
      };
    });

    const jdKeywords = extractJdKeywords(cleanedText, rawOutput.extractedRequirements?.coreSkills || []);
    const atsReport = computeAtsCoverage(cv, rawOutput.tailoredCv, jdKeywords);

    return {
      output: {
        detectedCompany: rawOutput.detectedCompany || company || 'Target Company',
        detectedJobTitle: rawOutput.detectedJobTitle || jobTitle || 'Target Role',
        extractedRequirements: rawOutput.extractedRequirements || { mustHave: [], coreSkills: jdKeywords, niceToHave: [] },
        tailoredCv: rawOutput.tailoredCv,
        changesSummary: Array.isArray(rawOutput.changesSummary) ? rawOutput.changesSummary : [],
        matchedKeywords: atsReport.matchedKeywords,
        atsReport
      },
      usedAI: true
    };
  } catch (err) {
    console.warn('[dynamicTailor] AI fallback to deterministic:', err.message);
    return {
      output: deterministicDynamicTailor(cv, company, jobTitle, cleanedText),
      usedAI: false
    };
  }
}

module.exports = {
  extractJdKeywords,
  computeAtsCoverage,
  tailorDynamicCv
};

