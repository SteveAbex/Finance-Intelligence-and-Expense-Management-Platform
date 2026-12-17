/**
 * Optional AI wording for insights (Claude). The model only rephrases facts the rules engine computed:
 * - It receives a de-identified record: rule, confidence, formatted facts and a draft. Never names, merchants,
 *   descriptions, account names or ids. The subject is the placeholder {{subject}}.
 * - Its output must pass the number-match guard; otherwise the caller keeps the template.
 * - Any error, refusal or malformed output returns null (template is used).
 */
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { CONFIDENCE_LABEL, type Finding } from "@/lib/domain/insights";
import { NARRATIVE_FIELDS, numbersMatch, SUBJECT_TOKEN, type Display, type NarrativeField } from "@/lib/domain/narrative";

export const AI_MODEL = process.env.AI_INSIGHTS_MODEL || "claude-opus-5-5";

const OutputSchema = z.object(Object.fromEntries(NARRATIVE_FIELDS.map((k) => [k, z.string().min(3).max(400)])) as Record<NarrativeField, z.ZodString>).strict();

const JSON_SCHEMA = {
  type: "object",
  properties: Object.fromEntries(NARRATIVE_FIELDS.map((k) => [k, { type: "string" }])),
  required: [...NARRATIVE_FIELDS],
  additionalProperties: false,
};

const SYSTEM = `You write short, warm, practical personal-finance insights for people in Nigeria.
You will receive one finding from a rules engine: its rule, confidence level, facts and a draft.
Rewrite the draft so it reads naturally and is specific, in plain British English.

Rules:
- Use only numbers that appear in the facts or the draft, copied exactly as written (same currency symbol, commas and decimals). Never calculate, round, estimate or add a number.
- Refer to the person's category, merchant or budget only as ${SUBJECT_TOKEN}, exactly as written.
- Never call spending wasteful, bad or irresponsible, and never shame. Essential spending is never something to cut.
- Match the confidence level: "Potential" and "Needs your confirmation" findings are possibilities to check, not facts.
- No financial product recommendations, no investment advice, no guarantees.
- Each field is one or two sentences: observation (what was noticed), why (why it matters), impact (the money involved), action (one concrete step), plan (how to do it), target (a measurable goal), timeframe (when).`;

export type NarrateClient = Pick<Anthropic, "beta">;

let cached: Anthropic | null = null;
function defaultClient(): Anthropic | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  cached ??= new Anthropic({ maxRetries: 2, timeout: 60_000 });
  return cached;
}

export function aiConfigured() {
  return !!process.env.ANTHROPIC_API_KEY;
}

/** The de-identified record sent to the model. Exported for tests and the privacy review. */
export function aiPayload(f: Finding, display: Display, draft: Record<string, string>) {
  return {
    rule: f.code,
    confidence: CONFIDENCE_LABEL[f.confidence],
    essential_spending: f.flags.essential ?? undefined,
    facts: display,
    draft,
  };
}

/**
 * Returns AI wording for a finding, or null if AI is not configured, fails, refuses, or uses a number
 * that is not in the facts. `draft` must be the template rendered with SUBJECT_TOKEN as the subject.
 */
export async function aiNarrative(f: Finding, display: Display, draft: Record<string, string>, client: NarrateClient | null = defaultClient()) {
  if (!client) return null;
  try {
    const response = await client.beta.messages.create({
      model: AI_MODEL,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: JSON_SCHEMA } },
      system: SYSTEM,
      messages: [{ role: "user", content: JSON.stringify(aiPayload(f, display, draft)) }],
    });
    if (response.stop_reason !== "end_turn") return null; // refusal, max_tokens, etc.
    const text = response.content.find((b) => b.type === "text");
    if (!text || text.type !== "text") return null;
    const parsed = OutputSchema.safeParse(JSON.parse(text.text));
    if (!parsed.success) return null;
    if (!numbersMatch(parsed.data, display, draft)) return null;
    return parsed.data;
  } catch (err) {
    if (err instanceof Anthropic.APIError) console.warn(`AI insight wording failed (${err.status ?? "network"}); using template`);
    else console.warn("AI insight wording failed; using template");
    return null;
  }
}
