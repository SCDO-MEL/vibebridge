import { getBridgeQuote, parseQuoteInput } from "@/lib/bridge/quote";
import { jsonError, readJson } from "@/lib/http";

export async function POST(request: Request) {
  const body = await readJson(request);
  const parsed = parseQuoteInput(body);
  if ("error" in parsed) {
    return jsonError(400, "BAD_REQUEST", parsed.error);
  }
  try {
    const quote = await getBridgeQuote(parsed);
    return Response.json(quote);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Quote failed";
    return jsonError(502, "QUOTE_FAILED", message);
  }
}
