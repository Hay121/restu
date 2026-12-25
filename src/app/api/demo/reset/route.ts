import type { NextRequest } from "next/server";
import { z } from "zod";
import { ownerRequest } from "@/app/api/owner-request";
import { takeResetSlot } from "@/domain/demo/limits";
import { resetDemoStore } from "@/domain/demo/sandbox";
import { BusinessError } from "@/domain/errors";
import { refuse } from "@/lib/http";

// Mengembalikan toko pada sesi ini ke isi awalnya. Halamannya harus dimuat ulang sesudah itu, karena semua id di dalamnya
// sudah berganti.
export const POST = (request: NextRequest) =>
  ownerRequest(request, z.object({}), async (tenantId) => {
    const tooMany = await takeResetSlot(tenantId);
    if (tooMany) throw new BusinessError("RATE_LIMITED", tooMany);
    if (!(await resetDemoStore(tenantId))) return refuse(401, "Toko demomu sudah berakhir. Buat yang baru dari halaman depan.");
    return Response.json({ ok: true });
  });
