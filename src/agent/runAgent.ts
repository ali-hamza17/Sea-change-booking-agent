import type OpenAI from "openai";
import type {
  ChatCompletionMessageParam,
  ChatCompletionMessageToolCall,
} from "openai/resources/chat/completions";
import { buildSystemPrompt } from "./systemPrompt.js";
import {
  TOOL_DEFINITIONS,
  URGENT_REPLY,
  bookAppointment,
  checkServiceArea,
  findAvailableSlots,
  handoverToStaff,
  looksUrgent,
  type Booking,
  type Handover,
} from "./tools.js";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AgentResult {
  reply: string;
  booking?: Booking;
  handover?: Handover;
  /** Names of the tools the agent called this turn, shown in the demo's activity log. */
  toolCalls: string[];
}

/** The small part of the OpenAI client the agent uses, so tests can pass a fake. */
export type ChatClient = Pick<OpenAI, "chat">;

const MAX_TOOL_ROUNDS = 5;

/**
 * Safety net: if the latest message may describe an emergency or risk of harm, return a fixed,
 * human-written reply and an urgent handover, without depending on the model (or even the API) working.
 */
export function urgentResponse(messages: ChatMessage[]): AgentResult | null {
  const last = messages[messages.length - 1];
  if (last?.role !== "user" || !looksUrgent(last.content)) return null;
  const { handover } = handoverToStaff({
    reason: "distress_or_risk",
    summary: "Possible emergency or risk of harm mentioned by the client. Urgent follow-up needed.",
  });
  return { reply: URGENT_REPLY, handover, toolCalls: ["handover_to_staff"] };
}

export async function runAgent(opts: {
  messages: ChatMessage[];
  client: ChatClient;
  model: string;
  now?: Date;
}): Promise<AgentResult> {
  const now = opts.now ?? new Date();

  const urgent = urgentResponse(opts.messages);
  if (urgent) return urgent;

  const convo: ChatCompletionMessageParam[] = [
    { role: "system", content: buildSystemPrompt(now) },
    ...opts.messages,
  ];

  const result: AgentResult = { reply: "", toolCalls: [] };

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const completion = await opts.client.chat.completions.create({
      model: opts.model,
      messages: convo,
      tools: TOOL_DEFINITIONS,
      temperature: 0.3,
    });

    const message = completion.choices[0]?.message;
    if (!message) break;

    const calls = (message.tool_calls ?? []).filter(
      (c): c is Extract<ChatCompletionMessageToolCall, { type: "function" }> => c.type === "function",
    );

    if (calls.length === 0) {
      result.reply = message.content?.trim() || "Sorry, I didn't catch that. Could you say it another way?";
      return result;
    }

    convo.push({ role: "assistant", content: message.content ?? null, tool_calls: calls });

    for (const call of calls) {
      const output = executeTool(call.function.name, call.function.arguments, now, result);
      const failed = typeof output === "object" && output !== null && "error" in output;
      result.toolCalls.push(failed ? `${call.function.name} (failed)` : call.function.name);
      convo.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(output) });
    }
  }

  // The model kept calling tools without answering: fail safe to a person.
  if (!result.handover) {
    result.handover = handoverToStaff({ reason: "unsure", summary: "Assistant could not complete the request." }).handover;
  }
  result.reply = "I'll pass this to our team so a person can help you directly. They'll be in touch soon.";
  return result;
}

function executeTool(name: string, rawArgs: string, now: Date, result: AgentResult): unknown {
  let args: Record<string, unknown>;
  try {
    args = JSON.parse(rawArgs || "{}");
  } catch {
    return { error: "Arguments were not valid JSON." };
  }
  const str = (key: string) => (typeof args[key] === "string" ? (args[key] as string) : "");

  switch (name) {
    case "check_service_area":
      return checkServiceArea(str("place"));

    case "find_available_slots":
      return findAvailableSlots(
        {
          service: str("service"),
          place: str("place"),
          time_preference: (["morning", "afternoon", "any"].includes(str("time_preference"))
            ? str("time_preference")
            : "any") as "morning" | "afternoon" | "any",
          after_date: str("after_date"),
        },
        now,
      );

    case "book_appointment": {
      if (result.handover) return { error: "Conversation has been handed over. Do not book." };
      const out = bookAppointment(
        {
          date: str("date"),
          time: str("time"),
          first_name: str("first_name"),
          service: str("service"),
          place: str("place"),
          funding_type: str("funding_type"),
        },
        now,
      );
      if ("booking" in out) result.booking = out.booking;
      return out;
    }

    case "handover_to_staff": {
      const out = handoverToStaff({ reason: str("reason"), summary: str("summary") });
      result.handover = out.handover;
      return out;
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
}
