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
          args: { date: slot.date, time: slot.time, first_name: "Ken", service: "Physiotherapy", place: "Adelaide", funding_type: "Private" },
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

  it("books on a later turn using only the date and time visible in the chat history", async () => {
    // Regression test: tool results are not sent back by the browser, so the booking must
    // work from what the client saw (date + time), not from a hidden slot ID.
    const slot = generateSlots("Positive behaviour support", "adelaide", NOW)[2];
    const { client } = fakeClient([
      {
        tool: {
          name: "book_appointment",
          args: { date: slot.date, time: slot.time, first_name: "Ali", service: "Positive behaviour support", place: "Adelaide", funding_type: "Private" },
        },
      },
      { content: "Booked!" },
    ]);
    const out = await runAgent({
      messages: [
        { role: "user", content: "Adelaide, positive behaviour support, private, I'm Ali" },
        { role: "assistant", content: `I have ${slot.date} at ${slot.time} with ${slot.clinician}. Does that suit?` },
        { role: "user", content: "yes" },
      ],
      client,
      model: "test",
      now: NOW,
    });
    expect(out.booking?.date).toBe(slot.date);
  });

  it("marks failed tool calls in the activity log", async () => {
    const { client } = fakeClient([
      {
        tool: {
          name: "book_appointment",
          args: { date: "2026-12-25", time: "07:30", first_name: "Ali", service: "Podiatry", place: "Adelaide", funding_type: "NDIS" },
        },
      },
      { content: "That time isn't free." },
    ]);
    const out = await runAgent({ messages: [{ role: "user", content: "book it" }], client, model: "test", now: NOW });
    expect(out.toolCalls).toEqual(["book_appointment (failed)"]);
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
          args: { date: slot.date, time: slot.time, first_name: "Ann", service: "Podiatry", place: "Adelaide", funding_type: "NDIS" },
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
