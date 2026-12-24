import fs from 'node:fs/promises';
import path from 'node:path';
import type { Express } from 'express';
import {
  DEFAULT_PROMPT_LLM_CONFIG,
  extractLlmText,
  resolveLlmEndpoint,
  type PromptLlmConfig,
  type PromptLlmEngine,
} from './prompt-enhancer';
import { sanitizeLlmAgentActions } from '../src/models/timelineAgent';

const AGENT_SYSTEM_PROMPT = `You are an expert film editor co-pilot inside Kai Media Studio.
Translate the user's editing request into a JSON object: { "summary": "...", "actions": [ ... ] }.
Allowed action objects ONLY:
1. {"type":"insert_gap","atSec":number,"durationSec":number,"splitCrossing":true}
2. {"type":"close_all_gaps"}
3. {"type":"add_transition","target":"all"|"at_playhead"|number,"transition":"crossfade"|"fadeblack"|"fadewhite"|"wipeleft"|"slideleft"|"slideright"|"zoomblur","duration":number}
4. {"type":"add_adjustment","name":string,"offset":number,"duration":number,"lookId":"lut-kodak-2383"|"lut-teal-orange"|"lut-fuji-eterna"|"lut-bleach-bypass"|"cinematic"|"warm-film"|"cool-moody"|"noir"|"cyberpunk","opacity":number}
5. {"type":"add_title","text":string,"offset":number,"duration":number,"style":"lower-third"|"center-title"|"lyric-pill"|"minimal"}
6. {"type":"add_marker","time":number,"label":string}
7. {"type":"ripple_trim","atSec":number,"edge":"head"|"tail"}
8. {"type":"audit_low_res","targetResolution":"1440p"|"2160p"}

Return ONLY valid JSON with no markdown fences and no explanation.`;

export async function installTimelineAgent(app: Express, dataDir: string) {
  const configFile = path.join(dataDir, 'prompt-llm.json');
  const providersFile = path.join(dataDir, 'providers.json');

  const loadConfig = async (): Promise<PromptLlmConfig> => {
    try {
      return { ...DEFAULT_PROMPT_LLM_CONFIG, ...JSON.parse(await fs.readFile(configFile, 'utf8')) };
    } catch {
      return { ...DEFAULT_PROMPT_LLM_CONFIG };
    }
  };

  const getKieKey = async (): Promise<string> => {
    try {
      const p = JSON.parse(await fs.readFile(providersFile, 'utf8'));
      if (typeof p?.keys?.kie === 'string' && p.keys.kie.trim()) return p.keys.kie.trim();
    } catch {
      // env fallback
    }
    return process.env.KIE_API_KEY || '';
  };

  app.post('/api/timeline-agent/plan', async (req, res) => {
    const { instruction, timelineSummary, engine: reqEngine } = req.body || {};
    if (typeof instruction !== 'string' || !instruction.trim()) {
      return res.status(400).json({ error: 'Enter an editing instruction.' });
    }
    const config = await loadConfig();
    const engine: PromptLlmEngine =
      reqEngine && ['kie-deepseek', 'kie-gemini', 'local'].includes(reqEngine) ? reqEngine : config.engine;
    const target = resolveLlmEndpoint(config, engine);

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (target.authMode === 'kie') {
      const key = await getKieKey();
      if (!key) {
        return res.status(400).json({ error: 'KIE_API_KEY is not configured. Configure it in Settings or switch to Local (Gemma/Ollama).' });
      }
      headers.Authorization = `Bearer ${key}`;
    } else if (config.localApiKey) {
      headers.Authorization = `Bearer ${config.localApiKey}`;
    }

    const userContent = `Timeline state:\n${JSON.stringify(timelineSummary || {})}\n\nUser request:\n${instruction.trim()}`;
    const payload =
      target.wireFormat === 'responses'
        ? { model: target.model, instructions: AGENT_SYSTEM_PROMPT, input: userContent, stream: false }
        : {
            model: target.model,
            messages: [
              { role: 'system', content: AGENT_SYSTEM_PROMPT },
              { role: 'user', content: userContent },
            ],
            temperature: 0.2,
            stream: false,
          };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      const response = await fetch(target.url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg = body?.error?.message || body?.error || `LLM returned ${response.status}`;
        return res.status(502).json({ error: String(msg) });
      }
      const text = extractLlmText(body).replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
      let parsed: any;
      try {
        parsed = JSON.parse(text);
      } catch {
        const match = text.match(/\{[\s\S]*\}/);
        parsed = match ? JSON.parse(match[0]) : null;
      }
      const actions = sanitizeLlmAgentActions(parsed?.actions);
      if (!actions.length) {
        return res.status(422).json({ error: 'LLM did not produce any valid timeline actions. Try a more specific instruction.' });
      }
      res.json({
        source: 'llm',
        model: target.model,
        summary: typeof parsed?.summary === 'string' && parsed.summary.trim() ? parsed.summary.trim() : `Planned ${actions.length} actions via ${target.model}`,
        actions,
      });
    } catch (e: any) {
      res.status(503).json({
        error:
          e?.name === 'AbortError'
            ? 'Timeline Co-Pilot timed out (45s).'
            : engine === 'local'
              ? `Could not connect to local LLM at ${target.url}. Start Ollama/LM Studio or switch to Kie.`
              : e?.message || 'Timeline Co-Pilot request failed.',
      });
    } finally {
      clearTimeout(timer);
    }
  });
}
