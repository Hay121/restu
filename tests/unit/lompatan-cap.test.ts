import { describe, expect, it } from "vitest";
import { jumpFrom } from "@/ui/stamp/stamp-tool";

const mark = { left: 100, top: 400, width: 200, height: 90 };

describe("lompatan sosok Restu ke bekas capnya", () => {
  it("berangkat dari kakinya di tempat ia berdiri, mengecil sampai seukuran sosok di sana", () => {
    const jump = jumpFrom({ left: 20, top: 100, width: 50, height: 71 }, mark);
    expect(jump.width).toBeGreaterThan(mark.width); // Alasnya lebih sempit dari badannya, jadi gambarnya lebih lebar dari bekasnya.
    expect(jump.scale).toBeCloseTo(50 / jump.width);
    expect(jump.x).toBe(45 - 200);
    expect(jump.y).toBeLessThan(0);
  });

  it.each([undefined, { left: 0, top: 0, width: 0, height: 0 }])("turun dari atas layar bila sosoknya tidak tampil: %o", (figure) => {
    const { x, y, scale } = jumpFrom(figure, mark);
    expect([x, scale]).toEqual([0, 1]);
    expect(y).toBeLessThan(-mark.top); // Kakinya masih di luar layar.
  });
});
