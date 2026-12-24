import { createHmac } from "node:crypto";
import { env } from "../lib/env.ts";

// Nomor rujukan dari penyedia simulasi. Tetap untuk kunci yang sama, dan tidak bisa ditebak dari kuncinya.
export const referenceFor = (key: string) => createHmac("sha256", env().SESSION_SECRET).update(key).digest("hex").slice(0, 32);
