import { describe, expect, it } from "vitest";
import {
  calcDuration, durationAdjective, emptyCertificateForm, formatDate, isIsoDate, toIsoDate, validateCertificateForm, verifyUrl,
} from "./certificates";

describe("dates", () => {
  it("accepts only real calendar dates", () => {
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(isIsoDate("2026-02-31")).toBe(false);
    expect(isIsoDate("2026-2-3")).toBe(false);
    expect(isIsoDate("")).toBe(false);
  });
  it("reads Indian day-first dates", () => {
    expect(toIsoDate("01/06/2026")).toBe("2026-06-01");
    expect(toIsoDate("1-6-2026")).toBe("2026-06-01");
    expect(toIsoDate("31/02/2026")).toBe("");
    expect(toIsoDate("garbage")).toBe("");
  });
  it("formats without timezone shifts", () => {
    expect(formatDate("2026-06-01")).toBe("01 June 2026");
    expect(formatDate("")).toBe("");
  });
});

describe("duration", () => {
  it("3 calendar months", () => expect(calcDuration("2026-06-01", "2026-08-31")).toBe("3 Months"));
  it("1 month", () => expect(calcDuration("2026-06-01", "2026-06-30")).toBe("1 Month"));
  it("weeks", () => expect(calcDuration("2026-06-01", "2026-06-21")).toBe("3 Weeks"));
  it("days", () => expect(calcDuration("2026-06-01", "2026-06-05")).toBe("5 Days"));
  it("empty for reversed or invalid dates", () => {
    expect(calcDuration("2026-06-10", "2026-06-01")).toBe("");
    expect(calcDuration("x", "2026-06-01")).toBe("");
  });
  it("adjective form for a sentence", () => {
    expect(durationAdjective("3 Months")).toBe("3-month");
    expect(durationAdjective("1 Month")).toBe("1-month");
  });
});

describe("verifyUrl", () => {
  it("builds the public link without double slashes", () => {
    expect(verifyUrl("NXC-INT-2026-ABC234", { verifyBaseUrl: "https://narayanixconnect.in/verify/" }))
      .toBe("https://narayanixconnect.in/verify/NXC-INT-2026-ABC234");
  });
  it("encodes unusual ids", () => {
    expect(verifyUrl("a b", { verifyBaseUrl: "https://x.in/verify" })).toBe("https://x.in/verify/a%20b");
  });
});

describe("validateCertificateForm", () => {
  const good = () => ({
    ...emptyCertificateForm(), studentName: "A", college: "C", projectId: 1, signatoryId: 2, domain: "D", techStack: "T",
    startDate: "2026-06-01", endDate: "2026-08-31",
  });
  it("passes a complete form", () => expect(validateCertificateForm(good())).toBeNull());
  it("requires the core fields", () => {
    expect(validateCertificateForm({ ...good(), studentName: " " })).toMatch(/Student name/);
    expect(validateCertificateForm({ ...good(), projectId: null })).toMatch(/project/i);
    expect(validateCertificateForm({ ...good(), signatoryId: null })).toMatch(/signatory/i);
  });
  it("checks email, order of dates", () => {
    expect(validateCertificateForm({ ...good(), studentEmail: "nope" })).toMatch(/email/i);
    expect(validateCertificateForm({ ...good(), endDate: "2026-05-01" })).toMatch(/before/);
  });
});
