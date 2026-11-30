import OpenAI from "openai";
import { runAgent, urgentResponse, type ChatClient, type ChatMessage } from "./runAgent.js";

/** Limits that keep a public demo cheap and hard to abuse. */
export const LIMITS = { maxMessages: 30, maxChars: 1000 } as const;

export interface HandleResult {
  status: number;
  body: unknown;
}

/** Validates the request body and returns the cleaned conversation, or an error message. */
export function parseMessages(body: unknown): ChatMessage[] | string {
  if (!body || typeof body !== "object" || !Array.isArray((body as { messages?: unknown }).messages)) {
    return "Body must be { messages: [...] }.";
  }
  const raw = (body as { messages: unknown[] }).messages;
  if (raw.length === 0) return "At least one message is required.";
  if (raw.length > LIMITS.maxMessages) return "This conversation is too long for the demo. Please start a new one.";

  const messages: ChatMessage[] = [];
  for (const m of raw) {
    if (!m || typeof m !== "object") return "Invalid message.";
    const { role, content } = m as { role?: unknown; content?: unknown };
    if (role !== "user" && role !== "assistant") return "Invalid message role.";
    if (typeof content !== "string" || !content.trim()) return "Messages must be non-empty text.";
    if (content.length > LIMITS.maxChars) return `Messages must be under ${LIMITS.maxChars} characters.`;
    messages.push({ role, content });
  }
  if (messages[messages.length - 1].role !== "user") return "The last message must come from the user.";
  return messages;
}

export async function handleChat(
  body: unknown,
  env: { OPENAI_API_KEY?: string; OPENAI_MODEL?: string },
  client?: ChatClient,
): Promise<HandleResult> {
  const messages = parseMessages(body);
  if (typeof messages === "string") return { status: 400, body: { error: messages } };

  // Urgent messages are answered even if the model or API key is unavailable.
  const urgent = urgentResponse(messages);
  if (urgent) return { status: 200, body: urgent };

  if (!client && !env.OPENAI_API_KEY) {
    return { status: 500, body: { error: "Server is missing OPENAI_API_KEY." } };
  }

  try {
    const result = await runAgent({
      messages,
      client: client ?? new OpenAI({ apiKey: env.OPENAI_API_KEY }),
      model: env.OPENAI_MODEL || "gpt-4o-mini",
    });
    return { status: 200, body: result };
  } catch (err) {
    console.error("Agent error", err);
    return {
      status: 502,
      body: { error: "The assistant is unavailable right now. Please try again, or call the office." },
    };
  }
}
