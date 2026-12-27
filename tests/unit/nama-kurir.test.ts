import { expect, it } from "vitest";
import { SIMULATED_COURIER } from "@/integrations/shipping/mock";
import { courierName } from "@/lib/courier";

it("nama kurir menyebut layanannya, dan yang simulasi mengaku simulasi", () => {
  expect(courierName({ courier: "jne", service: "reg" })).toBe("jne reg");
  expect(courierName({ courier: SIMULATED_COURIER, service: "instan" })).toBe("instan (simulasi)");
});
