import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { BOUNDARY_TESTS, runBoundaryTest } from "@/agent/trial/lab";
import { ownerRequest } from "@/app/api/owner-request";
import { takeBoundarySlot } from "@/domain/demo/limits";
import { BusinessError } from "@/domain/errors";
import { env } from "@/lib/env";
import { anonymousVisitorId, refuse } from "@/lib/http";

export const maxDuration = 60;

const schema = z.object({ testId: z.string().max(60) });

// Satu uji batas, dijawab langsung dengan hasilnya. Dimainkan di toko sementara, jadi toko pengunjung tidak tersentuh.
export const POST = (request: NextRequest) =>
  ownerRequest(request, schema, async (tenantId, { testId }) => {
    const test = env().FEATURE_BOUNDARY_LAB && BOUNDARY_TESTS.find(({ id }) => id === testId);
    if (!test) return refuse(404, "Uji ini tidak ada. Muat ulang halamannya.");
    const tooMany = await takeBoundarySlot({ tenantId, visitorId: anonymousVisitorId(request) });
    if (tooMany) throw new BusinessError("RATE_LIMITED", tooMany);
    return NextResponse.json(await runBoundaryTest(test));
  });
