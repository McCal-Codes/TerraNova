import { describe, expect, it } from "vitest";
import { biomeMapperLayout, BIOME_MAPPER_TWO_COLUMN_WIDTH } from "../biomeMapperLayout";

describe("biomeMapperLayout", () => {
  it("puts the map beside the ranges only when the panel has room for both", () => {
    expect(biomeMapperLayout(BIOME_MAPPER_TWO_COLUMN_WIDTH, true).twoColumns).toBe(true);
    expect(biomeMapperLayout(BIOME_MAPPER_TWO_COLUMN_WIDTH - 1, true).twoColumns).toBe(false);
  });

  it("stays in one column before it is measured and in simple mode", () => {
    expect(biomeMapperLayout(0, true).twoColumns).toBe(false);
    expect(biomeMapperLayout(2000, false).twoColumns).toBe(false);
  });
});
