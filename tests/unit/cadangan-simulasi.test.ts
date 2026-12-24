import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderError, type FailureKind } from "@/integrations/errors";
import { withFallback } from "@/integrations/fallback";
import * as config from "@/lib/env";
import * as logger from "@/lib/logger";

type Provider = { name: "nyata" | "mock" };
const real: Provider = { name: "nyata" };
const simulation: Provider = { name: "mock" };
const failing = (kind: FailureKind) => vi.fn(async (provider: Provider) => {
  if (provider.name === "nyata") throw new ProviderError("nyata", kind, "UJI");
  return { url: "/" };
});
const allow = (isAllowed: boolean) => vi.spyOn(config, "env").mockReturnValue({ ALLOW_SIM_FALLBACK: isAllowed } as config.Env);

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(logger, "logError").mockImplementation(() => {});
});

describe("pindah ke simulasi", () => {
  it("tidak terjadi selama penyedianya menjawab", async () => {
    allow(true);
    const run = vi.fn(async () => ({ url: "/" }));
    expect(await withFallback({ chosen: real, simulation }, run)).toEqual({ url: "/", provider: "nyata" });
    expect(run).toHaveBeenCalledOnce();
  });

  it("menyebut siapa yang benar-benar mengerjakan, dan kegagalannya tercatat", async () => {
    allow(true);
    expect(await withFallback({ chosen: real, simulation }, failing("unavailable"))).toEqual({ url: "/", provider: "mock" });
    expect(logger.logError).toHaveBeenCalledOnce();
  });

  it("tidak terjadi bila tidak diizinkan", async () => {
    allow(false);
    await expect(withFallback({ chosen: real, simulation }, failing("unavailable"))).rejects.toThrow("UJI");
  });

  it.each(["rejected", "uncertain"] as const)("tidak terjadi untuk %s, kecuali pemanggilnya mengizinkan", async (kind) => {
    allow(true);
    await expect(withFallback({ chosen: real, simulation }, failing(kind))).rejects.toThrow("UJI");
    expect(await withFallback({ chosen: real, simulation, when: [kind] }, failing(kind))).toMatchObject({ provider: "mock" });
  });

  it("tidak menutupi galat yang bukan dari penyedianya", async () => {
    allow(true);
    const broken = vi.fn(async () => {
      throw new Error("salah kode");
    });
    await expect(withFallback({ chosen: real, simulation }, broken)).rejects.toThrow("salah kode");
    expect(broken).toHaveBeenCalledOnce();
  });

  it("tidak mengulang simulasi yang gagal", async () => {
    allow(true);
    const run = vi.fn(async () => {
      throw new ProviderError("mock", "unavailable", "UJI");
    });
    await expect(withFallback({ chosen: simulation, simulation }, run)).rejects.toThrow("UJI");
    expect(run).toHaveBeenCalledOnce();
  });
});
