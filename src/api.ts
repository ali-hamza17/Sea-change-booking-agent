import type { AgentResult, ChatMessage } from "./agent/runAgent";

export async function sendChat(messages: ChatMessage[]): Promise<AgentResult> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
  return data as AgentResult;
}
