import { requirePageUser } from "@/lib/auth";
import { CalendarView } from "@/components/calendar/calendar-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Calendário" };

export default async function CalendarPage() {
  await requirePageUser("/calendar");
  return <CalendarView />;
}
