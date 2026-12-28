import { getSessionUser } from "@/server/modules/auth/auth.service";
import { FinanceApp } from "@/components/FinanceApp";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getSessionUser();
  const appName = process.env.APP_NAME ?? "Trackly";
  const enableDemo = process.env.ENABLE_DEMO_LOGIN !== "false";
  return <FinanceApp initialUser={user} appName={appName} enableDemo={enableDemo} />;
}
