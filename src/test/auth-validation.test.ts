import { describe, expect, it } from "vitest";

import { isValidEmail, isValidMatric, normalizeMatric, passwordProblem } from "@/lib/rollcall-validation";

describe("auth validation", () => {
  it("normalizes matric numbers case-insensitively and ignores spaces", () => {
    expect(normalizeMatric(" csc/2020 /001 ")).toBe("CSC/2020/001");
    expect(normalizeMatric("csc/2020/001")).toBe(normalizeMatric("CSC/2020/001"));
  });

  it("accepts realistic matric numbers and rejects junk", () => {
    expect(isValidMatric("CSC/2020/001")).toBe(true);
    expect(isValidMatric("20/52HA001")).toBe(true);
    expect(isValidMatric("ab")).toBe(false);
    expect(isValidMatric("<script>alert(1)</script>")).toBe(false);
  });

  it("validates email shape", () => {
    expect(isValidEmail("cr@school.edu.ng")).toBe(true);
    expect(isValidEmail("not-an-email")).toBe(false);
  });

  it("enforces password length", () => {
    expect(passwordProblem("short")).not.toBeNull();
    expect(passwordProblem("long-enough-1")).toBeNull();
    expect(passwordProblem("x".repeat(73))).not.toBeNull();
  });
});
