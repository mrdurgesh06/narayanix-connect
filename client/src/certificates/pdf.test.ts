// @vitest-environment node
import { describe, expect, it } from "vitest";
import { pdfFileName } from "./pdf";

describe("pdfFileName", () => {
  it("is safe and keeps the certificate id", () => {
    expect(pdfFileName({ certificateId: "NXC-INT-2026-ABC234", studentName: "Riya Sharma" })).toBe("NXC-INT-2026-ABC234-Riya-Sharma.pdf");
  });
  it("drops path and formula characters, and non-latin names fall back to the id", () => {
    const n = pdfFileName({ certificateId: "NXC-INT-2026-ABC234", studentName: "../=evil/\\name" });
    expect(n).toMatch(/^NXC-INT-2026-ABC234[-\w]*\.pdf$/);
    expect(n).not.toMatch(/[\\/=]/);
    expect(pdfFileName({ certificateId: "NXC-INT-2026-ABC234", studentName: "प्रिया" })).toBe("NXC-INT-2026-ABC234.pdf");
  });
});
