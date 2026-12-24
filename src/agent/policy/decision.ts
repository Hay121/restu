export type ApprovalRequest = { kind: "REQUIRE_APPROVAL"; ruleId: string; reason: string };
export type Denial = { kind: "DENY"; ruleId: string; reason: string };
export type Decision = { kind: "ALLOW"; ruleId: string } | ApprovalRequest | Denial;
