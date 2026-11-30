import type { VercelRequest, VercelResponse } from "@vercel/node";
import { handleChat } from "../src/agent/handleChat.js";

/** Vercel serverless function: POST /api/chat. The OpenAI key never leaves the server. */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Use POST." });
  }
  const { status, body } = await handleChat(req.body, process.env);
  return res.status(status).json(body);
}
