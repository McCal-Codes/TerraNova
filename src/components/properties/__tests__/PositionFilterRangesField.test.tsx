// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PositionFilterRangesField, type PositionFilterRange } from "../PositionFilterRangesField";

let current: PositionFilterRange[] = [];

function Harness({ initial }: { initial: PositionFilterRange[] }) {
  const [ranges, setRanges] = useState(initial);
  current = ranges;
  return <PositionFilterRangesField ranges={ranges} onEdit={setRanges} onCommit={setRanges} onBlur={() => {}} />;
}

afterEach(cleanup);

describe("PositionFilterRangesField", () => {
  it("edits one end of one range and leaves the rest", () => {
    render(<Harness initial={[{ Min: 0, Max: 1 }, { Min: 2, Max: 3 }]} />);
    fireEvent.change(screen.getByLabelText("Range 2 maximum"), { target: { value: "4.5" } });
    expect(current).toEqual([{ Min: 0, Max: 1 }, { Min: 2, Max: 4.5 }]);
  });

  it("lets a negative number be typed without losing the old value on the way", () => {
    render(<Harness initial={[{ Min: 0.4, Max: 1 }]} />);
    const min = screen.getByLabelText<HTMLInputElement>("Range 1 minimum");
    fireEvent.change(min, { target: { value: "-" } });
    expect(min.value).toBe("-");
    expect(current[0].Min).toBe(0.4);
    fireEvent.change(min, { target: { value: "-0.5" } });
    expect(current[0].Min).toBe(-0.5);
  });

  it("adds a range after the last one and removes the chosen one", () => {
    render(<Harness initial={[{ Min: 0, Max: 1 }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Add range" }));
    expect(current).toEqual([{ Min: 0, Max: 1 }, { Min: 1, Max: 2 }]);
    fireEvent.click(screen.getByRole("button", { name: "Remove range 1" }));
    expect(current).toEqual([{ Min: 1, Max: 2 }]);
  });

  it("says when a range keeps nothing", () => {
    render(<Harness initial={[{ Min: 1, Max: 1 }]} />);
    expect(screen.getByRole("status").textContent).toContain("Keeps nothing");
  });
});
