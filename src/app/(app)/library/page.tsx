import { requirePageUser } from "@/lib/auth";
import { LibraryView } from "@/components/library/library-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Biblioteca" };

export default async function LibraryPage() {
  await requirePageUser("/library");
  return <LibraryView />;
}
