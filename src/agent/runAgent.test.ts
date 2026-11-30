import { describe, expect, it, vi } from "vitest";
import { runAgent, type ChatClient } from "./runAgent";
import { generateSlots } from "./tools";

const NOW = new Date("2026-12-01T00:00:00Z");

/** A fake OpenAI client that returns scripted replies, so the agent loop is tested without the network. */
function fakeClient(replies: Array<{ content?: string; tool?: { name: string; args: object } }>) {
  const create = vi.fn();
  for (const r of replies) {
    create.mockResolvedValueOnce({
      choices: [
        {
          message: {
            role: "assistant",
            content: r.content ?? null,
            tool_calls: r.tool
              ? [{ id: `call_${r.tool.name}`, type: "function", function: { name: r.tool.name, arguments: JSON.stringify(r.tool.args) } }]
              : undefined,
          },
        },
      ],
    });
  }
  return { client: { chat: { completions: { create } } } as unknown as ChatClient, create };
}

describe("runAgent", () => {
  it("runs a tool, feeds the result back, and returns the booking", async () => {
    const slot = generateSlots("Physiotherapy", "adelaide", NOW)[0];
    const { client, create } = fakeClient([
      {
        tool: {
          name: "book_appointment",
          args: { slot_id: slot.id, first_name: "Ken", service: "Physiotherapy", place: "Adelaide", funding_type: "Private" },
        },
      },
      { content: "You're booked, Ken!" },
    ]);

    const out = await runAgent({ messages: [{ role: "user", content: "Yes, book it" }], client, model: "test", now: NOW });

    expect(out.reply).toBe("You're booked, Ken!");
    expect(out.booking?.firstName).toBe("Ken");
    expect(out.toolCalls).toEqual(["book_appointment"]);
    // Second call must include the tool result.
    const secondCallMessages = create.mock.calls[1][0].messages;
    expect(secondCallMessages.at(-1)).toMatchObject({ role: "tool", tool_call_id: "call_book_appointment" });
  });

  it("answers urgent messages with a fixed reply and a handover, without calling the model", async () => {
    const { client, create } = fakeClient([]);
    const out = await runAgent({
      messages: [{ role: "user", content: "my dad has chest pain right now" }],
      client,
      model: "test",
      now: NOW,
    });
    expect(create).not.toHaveBeenCalled();
    expect(out.reply).toContain("000");
    expect(out.handover?.urgent).toBe(true);
  });

  it("refuses to book after a handover in the same turn", async () => {
    const slot = generateSlots("Podiatry", "adelaide", NOW)[0];
    const { client } = fakeClient([
      { tool: { name: "handover_to_staff", args: { reason: "clinical_question", summary: "Asked about medication." } } },
      {
        tool: {
          name: "book_appointment",
          args: { slot_id: slot.id, first_name: "Ann", service: "Podiatry", place: "Adelaide", funding_type: "NDIS" },
        },
      },
      { content: "A clinician will call you." },
    ]);
    const out = await runAgent({ messages: [{ role: "user", content: "Can I stop my tablets?" }], client, model: "test", now: NOW });
    expect(out.handover?.reason).toBe("clinical_question");
    expect(out.booking).toBeUndefined();
  });

  it("hands over if the model never stops calling tools", async () => {
    const loop = Array.from({ length: 5 }, () => ({ tool: { name: "check_service_area", args: { place: "Adelaide" } } }));
    const { client } = fakeClient(loop);
    const out = await runAgent({ messages: [{ role: "user", content: "hi" }], client, model: "test", now: NOW });
    expect(out.handover?.reason).toBe("unsure");
  });
});
