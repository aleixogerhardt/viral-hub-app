import { requirePageUser } from "@/lib/auth";
import { AiStudio } from "@/components/ai/ai-studio";

export const dynamic = "force-dynamic";
export const metadata = { title: "IA Studio" };

export default async function AiPage() {
  await requirePageUser("/ai");
  return <AiStudio />;
}
