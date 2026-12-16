import type { OfferSendStatus } from "@/generated/prisma/client";

const label: Record<OfferSendStatus, { text: string; cls: string }> = {
  SENT: { text: "enviado", cls: "text-primary-hover" },
  SKIPPED: { text: "sin configurar", cls: "text-muted" },
  FAILED: { text: "falló", cls: "text-danger" },
  PENDING: { text: "enviando…", cls: "text-muted" },
};

/** Estado de envío de un aviso por canal. */
export function SendStatus({ channel, status }: { channel: string; status: OfferSendStatus }) {
  const l = label[status];
  return (
    <span className="whitespace-nowrap text-xs">
      <span className="text-muted">{channel}:</span> <span className={l.cls}>{l.text}</span>
    </span>
  );
}
