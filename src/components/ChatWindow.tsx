import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ChatMessage } from "../agent/runAgent";
import { Button } from "../ui/components";

const STARTERS = [
  "I'd like to book a physio home visit",
  "I'm referring an NDIS participant for OT",
  "Do you cover Port Macquarie?",
];

export function ChatWindow(props: {
  messages: ChatMessage[];
  loading: boolean;
  disabled: boolean;
  error: string | null;
  onSend: (text: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [props.messages, props.loading]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || props.loading || props.disabled) return;
    props.onSend(text);
    setDraft("");
  }

  return (
    <div className="chat">
      <div className="chat-log" aria-live="polite">
        {props.messages.length === 0 && (
          <div className="chat-empty">
            <p>Hi! I can help you book a first home visit with one of our clinicians, or put you in touch with the team.</p>
            <div className="chips">
              {STARTERS.map((s) => (
                <Button key={s} variant="chip" onClick={() => props.onSend(s)}>
                  {s}
                </Button>
              ))}
            </div>
          </div>
        )}
        {props.messages.map((m, i) => (
          <div key={i} className={`bubble bubble-${m.role}`}>
            {m.content}
          </div>
        ))}
        {props.loading && <div className="bubble bubble-assistant typing">Typing…</div>}
        {props.error && <div className="chat-error" role="alert">{props.error}</div>}
        <div ref={endRef} />
      </div>

      <form className="chat-input" onSubmit={submit}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={props.disabled ? "A team member will take it from here" : "Type your message…"}
          disabled={props.disabled}
          maxLength={1000}
          aria-label="Message"
        />
        <Button type="submit" disabled={props.loading || props.disabled || !draft.trim()}>
          Send
        </Button>
      </form>
    </div>
  );
}
