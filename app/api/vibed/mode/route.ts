import { connection } from "next/server";
import { getHostedTerminalUrl, getRuntimeMode, runtimeLabel } from "@/lib/runtime";

export async function GET() {
  await connection();
  return Response.json({
    mode: getRuntimeMode(),
    label: runtimeLabel(),
    terminal: "live",
    terminalLabel: "Live Vibed Terminal · 0.7% total fee",
    hostedTerminalUrl: getHostedTerminalUrl(),
  });
}
