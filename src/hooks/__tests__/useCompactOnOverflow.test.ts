import { describe, expect, it } from "vitest";
import { nextCompact } from "../useCompactOnOverflow";

describe("nextCompact", () => {
  it("stays full while the content fits", () => {
    expect(nextCompact(false, 600, 600, null)).toEqual({ compact: false, fullWidth: null });
  });

  it("goes compact when the content overflows and remembers the full width", () => {
    expect(nextCompact(false, 500, 620, null)).toEqual({ compact: true, fullWidth: 620 });
  });

  it("stays compact until the full width fits again", () => {
    expect(nextCompact(true, 619, 400, 620).compact).toBe(true);
    expect(nextCompact(true, 620, 400, 620).compact).toBe(false);
  });

  it("changes nothing before the row is measured", () => {
    expect(nextCompact(false, 0, 0, null)).toEqual({ compact: false, fullWidth: null });
  });
});
