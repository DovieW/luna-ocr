import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { ResponseCreateParamsNonStreaming } from "openai/resources/responses/responses";
import type { ModelSpec } from "./models";
import { jsonSchema, resultSchema, SYSTEM_PROMPT, type OcrResult } from "./schema";
import { readApiKey } from "./credentials";

export interface InferenceResult {
  result: OcrResult;
  elapsedMs: number;
  inputTokens?: number;
  outputTokens?: number;
  cost?: number;
}

export interface InferenceOptions {
  systemPrompt?: string;
  userText?: string;
}

function dataUrl(bytes: Uint8Array, mime: string): string {
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}

function buildOpenAIRequest(model: ModelSpec, image: string, options: InferenceOptions): ResponseCreateParamsNonStreaming {
  return {
    model: model.model,
    service_tier: model.fastTier ? "fast" : undefined,
    reasoning: { effort: "none" },
    input: [
      { role: "system", content: options.systemPrompt ?? SYSTEM_PROMPT },
      { role: "user", content: [
        { type: "input_text", text: options.userText ?? "Process this image." },
        { type: "input_image", image_url: image, detail: "original" },
      ] },
    ],
    text: { format: zodTextFormat(resultSchema, "ocr_result") },
  };
}

export function buildRequest(model: ModelSpec, image: string, options: InferenceOptions = {}): Record<string, unknown> {
  if (model.responsesApi) return { ...buildOpenAIRequest(model, image, options) };
  const systemPrompt = options.systemPrompt ?? SYSTEM_PROMPT;
  const userText = options.userText ?? "Process this image.";
  return {
    model: model.model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: [{ type: "text", text: userText }, { type: "image_url", image_url: { url: image, detail: "auto" } }] },
    ],
    reasoning_effort: model.provider === "cerebras" || model.provider === "groq" ? "none" : undefined,
    reasoning: model.provider === "baseten" || model.provider === "together" ? { enabled: false } : undefined,
    response_format: model.schemaMode === "strict"
      ? { type: "json_schema", json_schema: { name: "ocr_result", strict: true, schema: jsonSchema } }
      : { type: "json_object" },
  };
}

export async function infer(model: ModelSpec, bytes: Uint8Array, mime = "image/png", fetcher: typeof fetch = fetch, options: InferenceOptions = {}): Promise<InferenceResult> {
  const key = await readApiKey(model.provider);
  const started = performance.now();
  const image = dataUrl(bytes, mime);
  if (model.responsesApi) {
    const client = new OpenAI({
      apiKey: key,
      baseURL: new URL(".", model.endpoint).href,
      fetch: fetcher,
      timeout: 30_000,
      maxRetries: 0,
    });
    const response = await client.responses.parse(buildOpenAIRequest(model, image, options)).catch((error: unknown) => {
      if (error instanceof OpenAI.APIError && error.status) {
        throw new Error(`${model.provider} returned HTTP ${error.status}`, { cause: error });
      }
      throw error;
    });
    if (response.output_parsed == null) {
      const reason = response.incomplete_details?.reason ?? response.status ?? "unknown";
      throw new Error(`OpenAI returned no structured OCR result (status or reason: ${reason})`);
    }
    return summarize(resultSchema.parse(response.output_parsed), response.usage?.input_tokens, response.usage?.output_tokens);
  }
  const response = await fetcher(model.endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(buildRequest(model, image, options)),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`${model.provider} returned HTTP ${response.status}`);
  const body: any = await response.json();
  const result = resultSchema.parse(JSON.parse(body.choices?.[0]?.message?.content ?? ""));
  return summarize(result, body.usage?.prompt_tokens ?? body.usage?.input_tokens, body.usage?.completion_tokens ?? body.usage?.output_tokens);

  function summarize(result: OcrResult, inputTokens?: number, outputTokens?: number): InferenceResult {
    const cost = inputTokens == null || outputTokens == null ? undefined : (inputTokens * model.inputPerMillion + outputTokens * model.outputPerMillion) / 1_000_000;
    return { result, elapsedMs: performance.now() - started, inputTokens, outputTokens, cost };
  }
}
