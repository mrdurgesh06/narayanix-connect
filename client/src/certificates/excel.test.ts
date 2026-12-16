// @vitest-environment node
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { COLUMNS, MAX_ROWS, parseSheet, safeCell } from "./excel";

const fileFrom = (aoa: unknown[][], type: "xlsx" | "csv" = "xlsx") => {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "S");
  const out = XLSX.write(wb, { type: "array", bookType: type });
  return new File([out], `t.${type}`);
};
const H = COLUMNS.map((c) => c.title);

describe("safeCell", () => {
  it("neutralises spreadsheet formulas", () => {
    expect(safeCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(safeCell("+1")).toBe("'+1");
    expect(safeCell("@x")).toBe("'@x");
    expect(safeCell("Aarav")).toBe("Aarav");
    expect(safeCell(null)).toBe("");
  });
});

describe("parseSheet", () => {
  it("maps columns by header and keeps the Excel row numbers", async () => {
    const r = await parseSheet(fileFrom([H, ["Aarav", "", "ABC", "", "", "SCORAM", "", "", "2026-06-01", "2026-08-31", "", ""]]));
    expect(r.missingHeaders).toEqual([]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ rowNumber: 2, studentName: "Aarav", college: "ABC", project: "SCORAM", startDate: "2026-06-01" });
  });
  it("reports missing required headers", async () => {
    const r = await parseSheet(fileFrom([["Student Name", "College"], ["A", "B"]]));
    expect(r.missingHeaders).toEqual(expect.arrayContaining(["Start Date", "End Date"]));
  });
  it("skips blank lines but keeps numbering", async () => {
    const r = await parseSheet(fileFrom([H, [], ["B", "", "C", "", "", "", "", "", "2026-06-01", "2026-06-30", "", ""]]));
    expect(r.rows.map((x) => x.rowNumber)).toEqual([3]);
  });
  it("turns Excel serial dates into yyyy-mm-dd", async () => {
    const aoa: unknown[][] = [H, ["C", "", "D", "", "", "", "", "", 46174, 46265, "", ""]];
    const r = await parseSheet(fileFrom(aoa));
    expect(r.rows[0].startDate).toBe("2026-06-01");
    expect(r.rows[0].endDate).toBe("2026-08-31");
  });
  it("reads CSV", async () => {
    const r = await parseSheet(fileFrom([H, ["Z", "", "Y", "", "", "", "", "", "2026-06-01", "2026-06-30", "", ""]], "csv"));
    expect(r.rows[0].studentName).toBe("Z");
  });
  it("limit constant is 500", () => expect(MAX_ROWS).toBe(500));
});
