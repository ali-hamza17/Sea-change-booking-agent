# Intake & Booking Assistant (demo)

An AI assistant that takes a new allied health client from first message to a **booked home visit**, and **hands over to a person** whenever it should.

Built by Ali Hamza as a demo for the Product Implementation Engineer role at Sea Change Health Professionals / Therapy Coalition. It is not an official Sea Change service. The services and regions come from their public website; clinician availability and booking references are **dummy data**.

## What it does

- Asks for the service needed, the client's suburb and how visits are funded, one question at a time.
- Checks the suburb against the real service regions.
- Offers available times and books one, then shows the booking in a summary panel.
- Hands over to staff (and stops booking) for clinical questions, distress or risk, out-of-area clients, unaccepted funding, complaints, or when the client asks for a person.
- Collects only what booking needs: first name, service, suburb and funding type. It never asks for diagnoses, NDIS numbers or addresses.

## How it is built

```
React + TypeScript UI  ──POST /api/chat──▶  Serverless function (TypeScript)
  src/App.tsx                                 api/chat.ts
  src/components/                             └─ src/agent/handleChat.ts   validates input, limits size
  src/ui/  (design tokens + components)           └─ src/agent/runAgent.ts  agent loop with OpenAI tool calling
                                                       └─ src/agent/tools.ts  the agent's tools (pure functions)
```

**Agent tools:** `check_service_area`, `find_available_slots`, `book_appointment`, `handover_to_staff`.

**Guardrails in code, not just in the prompt:**

- The agent can only book a genuinely free slot (checked by date and time); invented times are rejected and the real free slots are returned instead.
- Private funding is rejected in regions that don't accept private clients.
- No booking is possible after a handover.
- Messages that may describe an emergency or risk of harm get a fixed reply (000 and Lifeline 13 11 14) plus an urgent handover **before** the model is called, so this works even if the AI service is down.
- If the model loops on tools, the conversation is handed to a person.
- The OpenAI key stays on the server. Requests are validated (roles, length, conversation size) to keep a public demo cheap and safe.

## Tests

45 automated tests (Vitest) cover the tools, the safety net, input validation and the agent loop. The agent loop is tested with a fake OpenAI client, so the tests need no API key or network.

```
npm test
```

## Run locally

Requires Node.js 20+.

```
npm install
copy .env.example .env      # then put your OpenAI key in .env
npm run dev                 # open http://localhost:5173
```

## Deploy (Vercel)

1. Push this folder to a GitHub repository.
2. In Vercel, **Add New → Project**, import the repository (framework: Vite is detected automatically).
3. Under **Environment Variables**, add `OPENAI_API_KEY` (and optionally `OPENAI_MODEL`, default `gpt-4o-mini`).
4. Deploy. Set a monthly budget limit on the OpenAI account, because the link is public.

## What would change in production

- Real availability and bookings from the clinic's practice-management system instead of dummy slots.
- Handovers delivered to the admin team's inbox or CRM with the conversation attached.
- Rate limiting per visitor, conversation logging with consent, and a review of the prompt and handover rules with clinicians.
