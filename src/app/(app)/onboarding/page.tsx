import { requirePageUser } from "@/lib/auth";
import { OnboardingView } from "@/components/onboarding/onboarding-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Primeiros passos" };

export default async function OnboardingPage() {
  await requirePageUser("/onboarding");
  return <OnboardingView />;
}
