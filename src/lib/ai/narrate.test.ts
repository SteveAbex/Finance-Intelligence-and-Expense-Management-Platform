import { describe, expect, it, vi } from "vitest";
import { aiNarrative, aiPayload, type NarrateClient } from "@/lib/ai/narrate";
import type { Finding } from "@/lib/domain/insights";
import { NARRATIVE_FIELDS, SUBJECT_TOKEN, templateNarrative } from "@/lib/domain/narrative";

const finding: Finding = {
  code: "forgotten_subscription", confidence: "needs_confirmation", subjectKey: "showmax", subjectLabel: "Showmax premium - Tunde's card", periodKey: "2026-Q4", impactMinor: 440000, flags: {},
  facts: { amount: { kind: "money", minor: 440000 }, months: { kind: "count", value: 4 }, yearly_cost: { kind: "money", minor: 5280000 }, last_charged: { kind: "date", value: "2026-12-03" } },
};
const display = { amount: "₦4,400.00", months: "4", yearly_cost: "₦52,800.00", last_charged: "3 Dec 2026" };
const draft = templateNarrative({ ...finding, subjectLabel: SUBJECT_TOKEN }, display);

function fakeClient(reply: unknown, stop = "end_turn") {
  const create = vi.fn().mockResolvedValue({ stop_reason: stop, content: [{ type: "text", text: typeof reply === "string" ? reply : JSON.stringify(reply) }] });
  return { client: { beta: { messages: { create } } } as unknown as NarrateClient, create };
}
const good = Object.fromEntries(NARRATIVE_FIELDS.map((k) => [k, `${SUBJECT_TOKEN} costs ₦4,400.00 a month, ₦52,800.00 a year.`]));

describe("AI wording", () => {
  it("never sends the subject's name or ids, only the placeholder and formatted facts", () => {
    const body = JSON.stringify(aiPayload(finding, display, draft));
    expect(body).not.toContain("Showmax");
    expect(body).not.toContain("Tunde");
    expect(body).not.toContain("showmax");
    expect(body).toContain(SUBJECT_TOKEN);
  });
  it("uses the configured model with structured output and server-side fallbacks", async () => {
    const { client, create } = fakeClient(good);
    expect(await aiNarrative(finding, display, draft, client)).toEqual(good);
    const req = create.mock.calls[0][0];
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.fallbacks).toBe("default");
    expect(req.output_config.format.type).toBe("json_schema");
  });
  it("rejects output with an invented number", async () => {
    const { client } = fakeClient({ ...good, target: "Save ₦50,000.00 by March." });
    expect(await aiNarrative(finding, display, draft, client)).toBeNull();
  });
  it("rejects refusals, malformed JSON and missing fields", async () => {
    expect(await aiNarrative(finding, display, draft, fakeClient(good, "refusal").client)).toBeNull();
    expect(await aiNarrative(finding, display, draft, fakeClient("not json").client)).toBeNull();
    expect(await aiNarrative(finding, display, draft, fakeClient({ observation: "x" }).client)).toBeNull();
  });
  it("returns null on API errors and when no key is configured", async () => {
    const create = vi.fn().mockRejectedValue(new Error("network"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await aiNarrative(finding, display, draft, { beta: { messages: { create } } } as unknown as NarrateClient)).toBeNull();
    expect(await aiNarrative(finding, display, draft, null)).toBeNull();
    warn.mockRestore();
  });
});
