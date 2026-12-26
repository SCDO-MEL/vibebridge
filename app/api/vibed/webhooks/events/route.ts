import { connection } from "next/server";
import { viewerOwnsRemembered } from "@/lib/owned-ids";
import { listSandboxEvents, withLocalSandbox } from "@/lib/sandbox-cookie";
import { listWebhooks } from "@/lib/webhook-store";
import { getRuntimeMode, isLocalSandbox } from "@/lib/runtime";
import { requireViewer, viewerOwns } from "@/lib/viewer";
import { sandboxClientRefForCard, sandboxClientRefForPayment } from "@/lib/vibed/sandbox";
import type { WebhookEventRecord } from "@/lib/types";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function eventClientRef(data: Record<string, unknown>): string | null {
  if (typeof data.client_ref === "string") return data.client_ref;
  const payment = asRecord(data.payment);
  if (typeof payment?.client_ref === "string") return payment.client_ref;
  const card = asRecord(data.card);
  if (typeof card?.client_ref === "string") return card.client_ref;
  return null;
}

function eventCardId(data: Record<string, unknown>): string | null {
  if (typeof data.card_id === "string") return data.card_id;
  const payment = asRecord(data.payment);
  if (typeof payment?.card_id === "string") return payment.card_id;
  const card = asRecord(data.card);
  if (typeof card?.id === "string") return card.id;
  return null;
}

function eventPaymentId(data: Record<string, unknown>): string | null {
  const payment = asRecord(data.payment);
  if (typeof payment?.id === "string") return payment.id;
  if (typeof data.payment_id === "string") return data.payment_id;
  return null;
}

function redactEvent(event: WebhookEventRecord): WebhookEventRecord {
  if (!("code" in event.data)) return event;
  return { ...event, data: { ...event.data, code: "••••••" } };
}

function eventVisibleTo(event: WebhookEventRecord, viewerSub: string): boolean {
  const clientRef = eventClientRef(event.data);
  if (clientRef) return viewerOwns(clientRef, { sub: viewerSub });

  const cardId = eventCardId(event.data);
  if (cardId) {
    if (viewerOwnsRemembered(viewerSub, "card", cardId)) return true;
    if (isLocalSandbox() && sandboxClientRefForCard(cardId) === viewerSub) return true;
  }

  const paymentId = eventPaymentId(event.data);
  if (paymentId) {
    if (viewerOwnsRemembered(viewerSub, "payment", paymentId)) return true;
    if (isLocalSandbox() && sandboxClientRefForPayment(paymentId) === viewerSub) return true;
  }

  return false;
}

export async function GET(request: Request) {
  await connection();
  return withLocalSandbox(request, async () => {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    const events = isLocalSandbox() ? listSandboxEvents() : listWebhooks();
    return Response.json(
      {
        mode: getRuntimeMode(),
        data: events.filter((event) => eventVisibleTo(event, viewer.sub)).map((event) => redactEvent(event)),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  });
}
