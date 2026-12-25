// Batas angka di Batas Kuasa: diskon, nilai pesanan, refund, dan selisih ongkir.
export type LimitName = "discount" | "order" | "refund" | "shipping";
export type Overrun = { limit: LimitName; value: number };

// over: batas angka yang dilewati, untuk Naik Kepercayaan. Kosong bila restunya diminta karena sebab lain.
export type ApprovalRequest = { kind: "REQUIRE_APPROVAL"; ruleId: string; reason: string; over?: Overrun };
export type Denial = { kind: "DENY"; ruleId: string; reason: string };
export type Decision = { kind: "ALLOW"; ruleId: string } | ApprovalRequest | Denial;
