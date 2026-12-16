import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { describeCaveBand, PreviewApproximatedCallout } from "../PreviewApproximatedCallout";
import type { CaveGraphBand } from "@/utils/caveGraphBands";

const band: CaveGraphBand = {
  nodeId: "graph-1",
  generator: "Seedling_Woods_Caves",
  minY: 10,
  maxY: 130,
  fullMinY: 20,
  fullMaxY: 120,
  baseHeightName: "Base",
};

describe("PreviewApproximatedCallout", () => {
  it("says caves are not carved and where the game can carve them", () => {
    render(
      <PreviewApproximatedCallout nodes={[{ id: "graph-1", type: "Graph", label: "Graph" }]} caveBands={[band]} />,
    );
    expect(
      screen.getByText(
        "Caves (Seedling_Woods_Caves) are not carved here. In game they can appear between heights 10 and 130.",
      ),
    ).toBeTruthy();
    // The cave graph is described once, not also in the generic list.
    expect(screen.queryByText(/In-game results may differ/)).toBeNull();
  });

  it("does not invent a band when the graph has none", () => {
    expect(describeCaveBand({ ...band, generator: null, minY: null, maxY: null })).toBe(
      "Caves are not carved here. No depth band limits them in this graph.",
    );
  });

  it("says so when the caves are carved approximately", () => {
    expect(describeCaveBand(band, true)).toBe(
      "Caves (Seedling_Woods_Caves) are approximate: the tunnel size and depth are the game's, the layout is not. " +
        "In game they can appear between heights 10 and 130.",
    );
  });

  it("renders nothing when there is nothing to report", () => {
    const { container } = render(<PreviewApproximatedCallout nodes={[]} />);
    expect(container.firstChild).toBeNull();
  });
});
