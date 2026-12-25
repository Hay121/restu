import type { NextRequest } from "next/server";
import { z } from "zod";
import { ownerRequest } from "@/app/api/owner-request";
import { readTenant } from "@/db/tenant";
import { verifyAudit } from "@/domain/audit/verify";

// Tombol "Verifikasi rantai". Tidak mengubah apa pun. Memakai POST karena menghitung ulang semua catatan cukup berat, jadi
// tidak boleh dijalankan peramban sendiri, misalnya saat memuat tautan lebih dulu.
export const POST = (request: NextRequest) => ownerRequest(request, z.object({}), async (tenantId) => Response.json(await readTenant(tenantId, verifyAudit)));
