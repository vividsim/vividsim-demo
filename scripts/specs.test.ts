import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validateSpec } from "@/lab/validator";

const root = join(__dirname, "..", "specs");
const files = ["electronics", "structural", "mechanical"].flatMap((l) => readdirSync(join(root, l)).filter((f) => f.endsWith(".json")).map((f) => ({ lab: l, f })));

describe("component spec library", () => {
  it("has specs for every lab type", () => { for (const l of ["electronics", "structural", "mechanical"]) expect(files.some((x) => x.lab === l)).toBe(true); });
  it("has unique ids", () => {
    const ids = files.map((x) => JSON.parse(readFileSync(join(root, x.lab, x.f), "utf8")).id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  for (const { lab, f } of files) {
    it(`${lab}/${f} validates`, () => {
      const json = JSON.parse(readFileSync(join(root, lab, f), "utf8"));
      const v = validateSpec(json, { labType: lab as never });
      expect(v.issues.filter((i) => !i.fixed), JSON.stringify(v.issues)).toEqual([]);
      expect(v.issues.filter((i) => i.fixed), "pins should not need repairs").toEqual([]);
      expect(json.id).toBe(f.replace(/\.json$/, ""));
    });
  }
});
