import { destroySession } from "@/server/modules/auth/auth.service";
import { jsonOk } from "@/server/http";

export async function POST() {
  await destroySession();
  return jsonOk({ ok: true });
}
