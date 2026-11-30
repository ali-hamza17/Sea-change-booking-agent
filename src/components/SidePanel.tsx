import type { Booking, Handover } from "../agent/tools";
import { Badge, Card, Field } from "../ui/components";

const REASON_LABELS: Record<Handover["reason"], string> = {
  clinical_question: "Clinical question",
  distress_or_risk: "Distress or risk",
  outside_service_area: "Outside service area",
  funding_not_accepted: "Funding not accepted",
  complaint: "Complaint",
  client_asked_for_person: "Asked for a person",
  unsure: "Assistant unsure",
};

function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-AU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

export function SidePanel({ booking, handover, toolLog }: { booking?: Booking; handover?: Handover; toolLog: string[] }) {
  return (
    <aside className="side">
      {booking ? (
        <Card title="Booking confirmed" tone="success">
          <dl className="fields">
            <Field label="Reference" value={booking.reference} />
            <Field label="Client" value={booking.firstName} />
            <Field label="Service" value={booking.service} />
            <Field label="When" value={`${formatDate(booking.date)}, ${booking.time}`} />
            <Field label="Clinician" value={booking.clinician} />
            <Field label="Region" value={booking.regionName} />
            <Field label="Funding" value={booking.fundingType} />
          </dl>
        </Card>
      ) : (
        <Card title="Booking">
          <p className="muted">No booking yet. Details appear here as soon as one is made.</p>
        </Card>
      )}

      {handover && (
        <Card title="Handed over to the team" tone={handover.urgent ? "danger" : "warning"}>
          <p>
            <Badge tone={handover.urgent ? "danger" : "warning"}>{REASON_LABELS[handover.reason]}</Badge>{" "}
            <span className="muted">Ref {handover.reference}</span>
          </p>
          <p className="muted">Note for staff: {handover.summary}</p>
        </Card>
      )}

      <Card title="What the assistant did">
        {toolLog.length === 0 ? (
          <p className="muted">Each step the assistant takes (checking the area, finding times, booking) is listed here.</p>
        ) : (
          <ol className="log">
            {toolLog.map((t, i) => (
              <li key={i}>
                <code>{t}</code>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </aside>
  );
}
