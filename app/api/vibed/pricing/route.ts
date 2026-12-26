import { fetchVibedPricing } from "@/lib/vibed/pricing";
import { getRuntimeMode } from "@/lib/runtime";

export async function GET() {
  const pricing = await fetchVibedPricing();
  return Response.json({ ...pricing, mode: getRuntimeMode() });
}
