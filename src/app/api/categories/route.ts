import { NextRequest } from "next/server";
import { authRoute, created, ok, parseBody } from "@/lib/http";
import { categorySchema } from "@/lib/validation";
import { createCategory, listCategories } from "@/lib/videos";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return authRoute(request, async (user) => ok({ categories: listCategories(user.id) }));
}

export async function POST(request: NextRequest) {
  return authRoute(request, async (user) => {
    const body = await parseBody(request, categorySchema);
    const category = createCategory(user.id, body.name, body.color);
    return created({ category });
  });
}
