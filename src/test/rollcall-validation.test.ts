import { describe, expect, it } from "vitest";

import { isValidLateExtension } from "@/lib/rollcall-validation";

describe("late attendance extension", () => {
  it("allows whole-minute extensions from zero through 60 minutes only", () => {
    expect(isValidLateExtension(0)).toBe(true);
    expect(isValidLateExtension(60)).toBe(true);
    expect(isValidLateExtension(61)).toBe(false);
    expect(isValidLateExtension(-1)).toBe(false);
    expect(isValidLateExtension(1.5)).toBe(false);
  });
});