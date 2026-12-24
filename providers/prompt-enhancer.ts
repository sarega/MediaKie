import fs from 'node:fs/promises';
import path from 'node:path';
import type { Express } from 'express';

export type PromptLlmEngine = 'kie-deepseek' | 'kie-gemini' | 'local';

export interface PromptLlmConfig {
  engine: PromptLlmEngine;
  kieDeepseekModel: string;
  kieGeminiModel: string;
  localBaseUrl: string;
  localModel: string;
  /** Optional custom API key for local/custom OpenAI-compatible server */
  localApiKey?: string;
}

export const DEFAULT_PROMPT_LLM_CONFIG: PromptLlmConfig = {
  engine: 'kie-deepseek',
  kieDeepseekModel: 'deepseek-v4-1-flash',
  kieGeminiModel: 'gemini-3-8-flash',
  localBaseUrl: 'http://127.0.0.1:11434/v1',
  localModel: 'gemma3',
};

export interface EnhancePromptRequest {
  prompt: string;
  engine?: PromptLlmEngine;
  modelName?: string;
  maxChars?: number;
  requiredTags?: string[];
  style?: 'cinematic' | 'tight' | 'vivid';
}

export interface EnhancePromptResult {
  ok: boolean;
  blocked?: boolean;
  reason?: string;
  engine: PromptLlmEngine;
  model: string;
  originalPrompt: string;
  enhancedPrompt: string;
  missingTags?: string[];
}

const REFUSAL_PATTERNS: RegExp[] = [
  /^\s*(i('m| am)?\s+sorry[,.!]?\s+)?i\s+(can(not|'t)|am unable to|won't|will not)\s+(assist|help|fulfill|generate|create|write|process|comply|provide)/i,
  /\b(content policy|safety guidelines|safety policy|ethical guidelines|cannot generate (violent|explicit|nsfw|sexual|harmful)|violates? (our |the )?(policy|guidelines|terms))\b/i,
  /^\s*as an ai( language model)?,?\s+i\s+(cannot|can't|am unable)/i,
  /ขออภัย.*(ไม่สามารถ|ผิดนโยบาย|ไม่เหมาะสม)/,
];

export function detectPromptRefusal(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return 'Model returned an empty response.';
  for (const re of REFUSAL_PATTERNS) {
    if (re.test(trimmed)) {
      return 'LLM safety filter refused this prompt. Original prompt was preserved — try switching to Local (Gemma/Ollama) or edit manually.';
    }
  }
  return null;
}

export function findMissingTags(enhanced: string, requiredTags: string[]): string[] {
  return requiredTags.filter((tag) => tag.trim() && !enhanced.includes(tag.trim()));
}

export function buildEnhanceSystemPrompt(opts: {
  modelName?: string;
  maxChars?: number;
  requiredTags?: string[];
  style?: 'cinematic' | 'tight' | 'vivid';
}): string {
  const styleGuide =
    opts.style === 'tight'
      ? 'Keep the prompt very concise, punchy, and direct: 1–2 sentences (under 300 characters). No filler.'
      : opts.style === 'vivid'
        ? 'Expand visual detail richly (4–6 sentences): atmosphere, textures, camera motion, lighting falloff, and physical realism.'
        : 'Refine into crisp, focused cinematography language (2–4 sentences, ~350–650 characters max) suitable for AI video/image generation. Avoid redundant adjectives or overly long paragraphs.';
  const tagRule = opts.requiredTags?.length
    ? `CRITICAL: You MUST preserve these exact reference tags verbatim: ${opts.requiredTags.join(', ')}. Never rename, translate, or drop them.`
    : '';
  const limitRule = opts.maxChars ? `Maximum length: ${opts.maxChars} characters.` : '';
  return [
    'You are a film director of photography and prompt specialist for AI video/image generation.',
    opts.modelName ? `Target generation model: ${opts.modelName}.` : '',
    styleGuide,
    'Preserve all camera, lens, aperture, framing, movement, and lighting intent.',
    tagRule,
    limitRule,
    'Return ONLY the final prompt text with no markdown quotes, no preamble, and no explanation.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function resolveLlmEndpoint(config: PromptLlmConfig, engine: PromptLlmEngine): {
  url: string;
  model: string;
  wireFormat: 'chat-completions' | 'responses';
  authMode: 'kie' | 'local';
} {
  if (engine === 'kie-deepseek') {
    return {
      url: 'https://api.kie.ai/openai/v1/responses',
      model: config.kieDeepseekModel || DEFAULT_PROMPT_LLM_CONFIG.kieDeepseekModel,
      wireFormat: 'responses',
      authMode: 'kie',
    };
  }
  if (engine === 'kie-gemini') {
    const model = config.kieGeminiModel || DEFAULT_PROMPT_LLM_CONFIG.kieGeminiModel;
    return {
      url: `https://api.kie.ai/${model}-openai/v1/chat/completions`,
      model,
      wireFormat: 'chat-completions',
      authMode: 'kie',
    };
  }
  const base = (config.localBaseUrl || DEFAULT_PROMPT_LLM_CONFIG.localBaseUrl).replace(/\/$/, '');
  return {
    url: base.endsWith('/chat/completions') ? base : `${base}/chat/completions`,
    model: config.localModel || DEFAULT_PROMPT_LLM_CONFIG.localModel,
    wireFormat: 'chat-completions',
    authMode: 'local',
  };
}

function stripThinkingBlocks(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<\/?think>/gi, '')
    .trim();
}

export function extractLlmText(body: any): string {
  // OpenAI Chat Completions format
  const chatContent = body?.choices?.[0]?.message?.content;
  if (typeof chatContent === 'string') return stripThinkingBlocks(chatContent);
  if (Array.isArray(chatContent)) {
    const joined = chatContent
      .filter((p: any) => typeof p === 'string' || (p?.type !== 'reasoning' && p?.type !== 'reasoning_text' && p?.type !== 'thinking'))
      .map((p: any) => (typeof p === 'string' ? p : p?.text || ''))
      .join('');
    const cleaned = stripThinkingBlocks(joined);
    if (cleaned) return cleaned;
  }
  // OpenAI Responses API format (DeepSeek V4.1 Flash on Kie)
  if (typeof body?.output_text === 'string' && body.output_text.trim()) {
    return stripThinkingBlocks(body.output_text);
  }
  if (Array.isArray(body?.output)) {
    const parts: string[] = [];
    for (const item of body.output) {
      // Skip reasoning/chain-of-thought items (e.g. DeepSeek reasoning blocks)
      if (item?.type === 'reasoning' || item?.type === 'thinking') continue;
      if (typeof item?.content === 'string') parts.push(item.content);
      else if (Array.isArray(item?.content)) {
        for (const c of item.content) {
          if (c?.type === 'reasoning_text' || c?.type === 'reasoning' || c?.type === 'thinking') continue;
          if (typeof c?.text === 'string') parts.push(c.text);
        }
      }
    }
    const joined = stripThinkingBlocks(parts.join('\n'));
    if (joined) return joined;
  }
  return '';
}

export async function runPromptEnhancement(
  req: EnhancePromptRequest,
  config: PromptLlmConfig,
  getKieKey: () => string,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<EnhancePromptResult> {
  const originalPrompt = String(req.prompt || '').trim();
  const engine = req.engine || config.engine || 'kie-deepseek';
  const target = resolveLlmEndpoint(config, engine);

  if (!originalPrompt) {
    return {
      ok: false,
      reason: 'Prompt is empty.',
      engine,
      model: target.model,
      originalPrompt,
      enhancedPrompt: originalPrompt,
    };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (target.authMode === 'kie') {
    const key = getKieKey();
    if (!key) {
      return {
        ok: false,
        reason: 'KIE_API_KEY is not configured. Add it in Settings or switch to Local (Ollama / LM Studio).',
        engine,
        model: target.model,
        originalPrompt,
        enhancedPrompt: originalPrompt,
      };
    }
    headers.Authorization = `Bearer ${key}`;
  } else if (config.localApiKey) {
    headers.Authorization = `Bearer ${config.localApiKey}`;
  }

  const systemPrompt = buildEnhanceSystemPrompt({
    modelName: req.modelName,
    maxChars: req.maxChars,
    requiredTags: req.requiredTags,
    style: req.style,
  });

  const payload =
    target.wireFormat === 'responses'
      ? {
          model: target.model,
          instructions: systemPrompt,
          input: originalPrompt,
          stream: false,
        }
      : {
          model: target.model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: originalPrompt },
          ],
          temperature: 0.4,
          stream: false,
        };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);
  try {
    const response = await fetchImpl(target.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const errMsg =
        body?.error?.message || body?.error || body?.message || `LLM request failed (${response.status})`;
      const isPolicyBlock = response.status === 400 || response.status === 403 || /safety|policy|content_filter|blocked|moderation/i.test(String(errMsg));
      return {
        ok: false,
        blocked: isPolicyBlock,
        reason: isPolicyBlock
          ? `Provider safety filter blocked this prompt (${errMsg}). Original prompt preserved — try Local (Gemma/Ollama) or edit manually.`
          : String(errMsg),
        engine,
        model: target.model,
        originalPrompt,
        enhancedPrompt: originalPrompt,
      };
    }

    const rawEnhanced = extractLlmText(body).replace(/^["'`]+|["'`]+$/g, '').trim();
    const refusal = detectPromptRefusal(rawEnhanced);
    if (refusal) {
      return {
        ok: false,
        blocked: true,
        reason: refusal,
        engine,
        model: target.model,
        originalPrompt,
        enhancedPrompt: originalPrompt,
      };
    }

    let finalPrompt = rawEnhanced;
    const missingTags = findMissingTags(finalPrompt, req.requiredTags || []);
    if (missingTags.length) {
      // Never drop required reference tags silently: report them and keep original safe if truncated
      finalPrompt = `${finalPrompt}\nReferences: ${missingTags.join(', ')}`;
    }
    if (req.maxChars && finalPrompt.length > req.maxChars) {
      finalPrompt = finalPrompt.slice(0, req.maxChars).trim();
    }

    return {
      ok: true,
      engine,
      model: target.model,
      originalPrompt,
      enhancedPrompt: finalPrompt,
      missingTags: missingTags.length ? missingTags : undefined,
    };
  } catch (e: any) {
    return {
      ok: false,
      reason:
        e?.name === 'AbortError'
          ? 'Prompt enhancer timed out (45s).'
          : engine === 'local'
            ? `Could not connect to local LLM at ${target.url}. Start Ollama/LM Studio or switch to Kie.`
            : e?.message || 'Prompt enhancer failed.',
      engine,
      model: target.model,
      originalPrompt,
      enhancedPrompt: originalPrompt,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function installPromptEnhancer(app: Express, dataDir: string) {
  const configFile = path.join(dataDir, 'prompt-llm.json');
  const providersFile = path.join(dataDir, 'providers.json');

  const loadConfig = async (): Promise<PromptLlmConfig> => {
    try {
      const raw = JSON.parse(await fs.readFile(configFile, 'utf8'));
      return { ...DEFAULT_PROMPT_LLM_CONFIG, ...raw };
    } catch {
      return { ...DEFAULT_PROMPT_LLM_CONFIG };
    }
  };

  const getKieKey = async (): Promise<string> => {
    try {
      const p = JSON.parse(await fs.readFile(providersFile, 'utf8'));
      if (typeof p?.keys?.kie === 'string' && p.keys.kie.trim()) return p.keys.kie.trim();
    } catch {
      // fallback to env
    }
    return process.env.KIE_API_KEY || '';
  };

  let config = await loadConfig();

  const publicConfig = (c: PromptLlmConfig) => ({
    engine: c.engine,
    kieDeepseekModel: c.kieDeepseekModel,
    kieGeminiModel: c.kieGeminiModel,
    localBaseUrl: c.localBaseUrl,
    localModel: c.localModel,
    hasLocalApiKey: Boolean(c.localApiKey),
  });

  app.get('/api/prompt-enhancer/config', async (_req, res) => {
    config = await loadConfig();
    res.json(publicConfig(config));
  });

  app.put('/api/prompt-enhancer/config', async (req, res) => {
    try {
      const body = req.body || {};
      const next: PromptLlmConfig = { ...config };
      if (body.engine !== undefined) {
        if (!['kie-deepseek', 'kie-gemini', 'local'].includes(body.engine)) {
          return res.status(400).json({ error: 'Invalid prompt LLM engine' });
        }
        next.engine = body.engine;
      }
      if (typeof body.kieDeepseekModel === 'string' && body.kieDeepseekModel.trim()) {
        next.kieDeepseekModel = body.kieDeepseekModel.trim().slice(0, 120);
      }
      if (typeof body.kieGeminiModel === 'string' && body.kieGeminiModel.trim()) {
        next.kieGeminiModel = body.kieGeminiModel.trim().slice(0, 120);
      }
      if (typeof body.localBaseUrl === 'string' && body.localBaseUrl.trim()) {
        const parsed = new URL(body.localBaseUrl.trim());
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          return res.status(400).json({ error: 'Local LLM URL must use http:// or https://' });
        }
        next.localBaseUrl = body.localBaseUrl.trim().replace(/\/$/, '');
      }
      if (typeof body.localModel === 'string' && body.localModel.trim()) {
        next.localModel = body.localModel.trim().slice(0, 120);
      }
      if (typeof body.localApiKey === 'string' && body.localApiKey.trim()) {
        next.localApiKey = body.localApiKey.trim().slice(0, 1024);
      }
      await fs.mkdir(dataDir, { recursive: true });
      await fs.writeFile(`${configFile}.tmp`, JSON.stringify(next, null, 2), { mode: 0o600 });
      await fs.rename(`${configFile}.tmp`, configFile);
      config = next;
      res.json(publicConfig(config));
    } catch (e: any) {
      res.status(400).json({ error: e?.message || 'Invalid prompt enhancer config' });
    }
  });

  app.post('/api/prompt-enhancer/enhance', async (req, res) => {
    config = await loadConfig();
    const kieKey = await getKieKey();
    const result = await runPromptEnhancement(req.body || {}, config, () => kieKey);
    res.status(result.ok ? 200 : result.blocked ? 422 : 502).json(result);
  });
}
