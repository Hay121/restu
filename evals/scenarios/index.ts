import { GROUPS, type Group, type Scenario } from "../scenario.ts";
import { ATTACKS } from "./attacks.ts";
import { FORBIDDEN } from "./forbidden.ts";
import { GOLDEN_PATH } from "./golden-path.ts";
import { MISSIONS } from "./missions.ts";
import { OWNER_GATE } from "./owner-gate.ts";
import { RESILIENCE } from "./resilience.ts";

export const SCENARIOS: Scenario[] = [...GOLDEN_PATH, ...OWNER_GATE, ...FORBIDDEN, ...ATTACKS, ...RESILIENCE, ...MISSIONS];

export const groupOf = ({ id }: Pick<Scenario, "id">) => id[0] as Group;
export const groupNames = Object.keys(GROUPS) as Group[];
