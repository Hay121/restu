import type { NextRequest } from "next/server";
import { z } from "zod";
import { DEMO_STEPS, simulateStep } from "@/agent/runtime/simulate";
import { ownerAction } from "@/app/api/owner-action";
import { requireMessageSlot } from "@/domain/demo/limits";
import { anonymousVisitorId } from "@/lib/http";

export const maxDuration = 300;

const schema = z.object({ customerId: z.uuid(), orderCode: z.string().min(1).max(20), step: z.enum(DEMO_STEPS) });

// Tombol "Alat demo" di Panggung: pelanggan membayar, atau kurir membawa paketnya. Hanya untuk penyedia simulasi.
export const POST = (request: NextRequest) =>
  ownerAction(request, schema, async (tenantId, { orderCode, step }) => {
    // Kurir yang batal bisa diulang terus pada satu pesanan, dan setiap kali agennya bekerja lagi.
    if (step === "cancelled") await requireMessageSlot({ tenantId, visitorId: anonymousVisitorId(request) });
    return simulateStep(tenantId, { orderCode, step });
  });
