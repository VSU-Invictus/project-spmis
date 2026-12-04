import { FunctionError } from './errors.ts';

const apiKey = () => Deno.env.get('GEMINI_API_KEY');
const embeddingModel = () => Deno.env.get('GEMINI_EMBEDDING_MODEL') || 'gemini-embedding-001';
const generationModel = () => Deno.env.get('GEMINI_GENERATION_MODEL') || 'gemini-2.5-flash';
const EMBEDDING_DIMENSIONS = 768;

function requestTimeoutMs(): number {
  const parsed = Number(Deno.env.get('GEMINI_REQUEST_TIMEOUT_MS'));
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 15000;
}

function maxRetries(): number {
  const parsed = Number(Deno.env.get('GEMINI_MAX_RETRIES'));
  return Number.isFinite(parsed) && parsed >= 0 ? Math.min(3, Math.floor(parsed)) : 2;
}

function retryBaseMs(): number {
  const parsed = Number(Deno.env.get('GEMINI_RETRY_BASE_MS'));
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 300;
}

function isTransientStatus(status: number): boolean {
  return status === 500 || status === 502 || status === 503 || status === 504;
}

function sleep(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

async function geminiRequest(path: string, body: unknown): Promise<Record<string, unknown>> {
  const key = apiKey();
  if (!key) throw new FunctionError(500, 'AI_NOT_CONFIGURED', 'The AI provider is not configured.');

  const timeoutMs = requestTimeoutMs();
  const retries = maxRetries();
  const baseDelay = retryBaseMs();
  const url = `https://generativelanguage.googleapis.com/v1beta/${path}`;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': key,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (response.status === 429) {
        throw new FunctionError(429, 'RATE_LIMITED', 'The AI Chat Assistant is temporarily unavailable.', null, 'Try again later.');
      }
      if (response.ok) {
        return await response.json() as Record<string, unknown>;
      }
      const providerBody = await response.text();
      console.error(`Gemini API request failed (status=${response.status}, attempt=${attempt + 1}/${retries + 1}):`, providerBody.slice(0, 500));
      if (isTransientStatus(response.status) && attempt < retries) {
        await sleep(baseDelay * 2 ** attempt);
        continue;
      }
      throw new FunctionError(502, 'AI_PROVIDER_ERROR', 'The AI provider request failed.');
    } catch (err) {
      if (err instanceof FunctionError) throw err;
      const isTimeout = err instanceof DOMException
        ? err.name === 'AbortError'
        : (err as { name?: string })?.name === 'AbortError';
      console.error(`Gemini API network/${isTimeout ? 'timeout' : 'fetch'} error (attempt=${attempt + 1}/${retries + 1}):`, err instanceof Error ? err.message : String(err));
      if (attempt < retries) {
        await sleep(baseDelay * 2 ** attempt);
        continue;
      }
      if (isTimeout) {
        throw new FunctionError(504, 'AI_PROVIDER_TIMEOUT', 'The AI provider request timed out.', null, 'Wait a moment and retry your prompt.');
      }
      throw new FunctionError(502, 'AI_PROVIDER_ERROR', 'The AI provider request failed.');
    } finally {
      clearTimeout(timer);
    }
  }

  throw new FunctionError(502, 'AI_PROVIDER_ERROR', 'The AI provider request failed.');
}

export async function embedText(text: string): Promise<string> {
  const model = embeddingModel();
  const result = await geminiRequest(`models/${model}:embedContent`, {
    model: `models/${model}`,
    content: { parts: [{ text }] },
    outputDimensionality: EMBEDDING_DIMENSIONS,
  });
  const values = (result.embedding as { values?: unknown } | undefined)?.values;
  if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSIONS ||
    values.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
    throw new FunctionError(502, 'AI_PROVIDER_ERROR', 'The AI provider returned an invalid embedding.');
  }
  return `[${values.join(',')}]`;
}

export async function generateAnswer(prompt: string): Promise<string> {
  const model = generationModel();
  const generationConfig: Record<string, unknown> = { temperature: 0.2 };
  if (model.startsWith('gemini-2.5-flash')) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await geminiRequest(`models/${model}:generateContent`, {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig,
    });
    const candidates = result.candidates as Array<{ content?: { parts?: Array<{ text?: unknown }> } }> | undefined;
    const answer = candidates?.[0]?.content?.parts
      ?.map((part) => part.text)
      .filter((text): text is string => typeof text === 'string')
      .join('');
    if (answer) return answer;
    if (attempt === 0) {
      await sleep(retryBaseMs());
    }
  }

  throw new FunctionError(502, 'AI_PROVIDER_ERROR', 'The AI provider returned an empty response.');
}
