import { getSessionUser } from "@/server/modules/auth/auth.service";
import { jsonOk } from "@/server/http";

export async function GET() {
  const user = await getSessionUser();
  return jsonOk({ user });
}
