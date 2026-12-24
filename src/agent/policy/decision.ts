export type Decision =
  | { kind: "ALLOW"; ruleId: string }
  | { kind: "REQUIRE_APPROVAL"; ruleId: string; reason: string }
  | { kind: "DENY"; ruleId: string; reason: string };
