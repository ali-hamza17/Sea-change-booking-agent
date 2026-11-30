import { useState } from "react";
import type { ChatMessage } from "./agent/runAgent";
import type { Booking, Handover } from "./agent/tools";
import { sendChat } from "./api";
import { ChatWindow } from "./components/ChatWindow";
import { SidePanel } from "./components/SidePanel";
import { Button } from "./ui/components";

export default function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [booking, setBooking] = useState<Booking>();
  const [handover, setHandover] = useState<Handover>();
  const [toolLog, setToolLog] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(text: string) {
    const next: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    setLoading(true);
    setError(null);
    try {
      const result = await sendChat(next);
      setMessages([...next, { role: "assistant", content: result.reply }]);
      if (result.booking) setBooking(result.booking);
      if (result.handover) setHandover(result.handover);
      setToolLog((log) => [...log, ...result.toolCalls]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setMessages([]);
    setBooking(undefined);
    setHandover(undefined);
    setToolLog([]);
    setError(null);
  }

  return (
    <div className="page">
      <header className="header">
        <div>
          <h1>Intake &amp; Booking Assistant</h1>
          <p className="muted">
            Demo prepared by Ali Hamza for Sea Change Health Professionals. Not an official Sea Change service:
            availability is dummy data, so please don't enter real health information.
          </p>
        </div>
        <Button variant="secondary" onClick={reset}>
          Start over
        </Button>
      </header>

      <main className="layout">
        <ChatWindow messages={messages} loading={loading} disabled={!!handover} error={error} onSend={send} />
        <SidePanel booking={booking} handover={handover} toolLog={toolLog} />
      </main>
    </div>
  );
}
