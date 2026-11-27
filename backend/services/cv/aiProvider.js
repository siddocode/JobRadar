const { GoogleGenAI } = require('@google/genai');

const FALLBACK_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-2.5-flash',
  'gemini-2.0-flash'
];

const PER_ATTEMPT_TIMEOUT_MS = 20_000;

function extractJsonString(raw) {
  const trimmed = String(raw || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function isAiConfigured() {
  return Boolean((process.env.GEMINI_API_KEY || '').trim());
}

async function generateStructuredJson({ systemInstruction, userPrompt, model, temperature = 0.25 }) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_NOT_CONFIGURED');
  }

  const client = new GoogleGenAI({ apiKey });
  const primary = model || process.env.GEMINI_MODEL || process.env.GEMINI_API_MODEL || FALLBACK_MODELS[0];
  const candidateModels = Array.from(new Set([primary, ...FALLBACK_MODELS]));
  let lastError = null;

  for (const m of candidateModels) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PER_ATTEMPT_TIMEOUT_MS);

    try {
      const response = await client.models.generateContent({
        model: m,
        contents: userPrompt,
        config: {
          systemInstruction: `${systemInstruction}\n\nReturn ONLY a single valid JSON object. Do not wrap in markdown or add explanatory prose.`,
          responseMimeType: 'application/json',
          temperature,
          abortSignal: controller.signal
        }
      });
      clearTimeout(timer);

      const text = response.text ?? '';
      if (!text.trim()) throw new Error('Empty response from Gemini');

      const jsonText = extractJsonString(text);
      return JSON.parse(jsonText);
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      const msg = String(err?.message || '').toLowerCase();
      const shouldFallback =
        msg.includes('503') ||
        msg.includes('429') ||
        msg.includes('404') ||
        msg.includes('high demand') ||
        msg.includes('overloaded') ||
        msg.includes('abort');
      if (shouldFallback) continue;
      throw err;
    }
  }

  throw lastError || new Error('All Gemini models failed or timed out');
}

module.exports = {
  isAiConfigured,
  generateStructuredJson
};

