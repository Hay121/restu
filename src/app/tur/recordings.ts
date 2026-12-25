import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { StageView } from "@/agent/trace/stage";
import type { Recording } from "@/lib/recording";

const folder = join(process.cwd(), "src/app/tur/rekaman");

// Dibuat scripts/capture-tour.ts.
export const readRecordings = () => readdirSync(folder).map((name): Recording<StageView> => JSON.parse(readFileSync(join(folder, name), "utf8")));
