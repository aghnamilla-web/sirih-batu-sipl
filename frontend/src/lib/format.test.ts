import { describe, expect, it } from "vitest";
import { formatCoord, formatHa, formatInt, formatNumber, formatPercent, formatPlusMinus, formatShap } from "./format";

describe("format (PRD 3.3)", () => {
  it("uses the id-ID decimal comma and thousands dot", () => {
    expect(formatNumber(0.8642, 3)).toBe("0,864");
    expect(formatHa(19120.23)).toBe("19.120,23 ha");
    expect(formatInt(212447)).toBe("212.447");
    expect(formatPercent(0.4213)).toBe("42,1 %");
    expect(formatPlusMinus(0.8279, 0.0812)).toBe("0,8279 ± 0,0812");
  });

  it("signs SHAP values with + and a true minus", () => {
    expect(formatShap(0.2141)).toBe("+0,214");
    expect(formatShap(-0.0842)).toBe("−0,084");
    expect(formatShap(0.00001)).toBe("±0,000");
  });

  it("keeps a dot decimal for coordinates", () => {
    expect(formatCoord(-7.87123, 112.52678)).toBe("-7.8712, 112.5268");
  });

  it("returns the fallback for missing values", () => {
    expect(formatNumber(null)).toBe("—");
    expect(formatHa(Number.NaN)).toBe("—");
    expect(formatShap(undefined)).toBe("—");
  });
});
