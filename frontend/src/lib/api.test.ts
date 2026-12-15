import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiUrl, getHealth, getInspect, tileUrl } from "./api";

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

afterEach(() => vi.restoreAllMocks());

describe("api client", () => {
  it("builds URLs under /api/v1 and drops empty params", () => {
    expect(apiUrl("/stats", { level: "desa", id: undefined })).toMatch(/\/api\/v1\/stats\?level=desa$/);
    expect(tileUrl("cnn-kelas")).toMatch(/\/api\/v1\/tiles\/cnn-kelas\/\{z\}\/\{x\}\/\{y\}\.png$/);
  });

  it("treats a 503 DATA_NOT_READY from /health as an answer", async () => {
    vi.spyOn(globalThis, "fetch").mockReturnValue(json({ status: "DATA_NOT_READY", data_version: null, model_version: null }, 503));
    await expect(getHealth()).resolves.toMatchObject({ status: "DATA_NOT_READY" });
  });

  it("turns an error body into ApiError with its code", async () => {
    vi.spyOn(globalThis, "fetch").mockReturnValue(json({ code: "INVALID_COORDINATE", message: "Koordinat tidak valid." }, 422));
    const err = await getInspect(999, 0).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 422, code: "INVALID_COORDINATE" });
  });

  it("reports a network failure as NETWORK_ERROR", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(getHealth()).rejects.toMatchObject({ code: "NETWORK_ERROR" });
  });
});
