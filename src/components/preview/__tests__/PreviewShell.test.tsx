import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { usePreviewStore } from "@/stores/previewStore";
import {
  inspectorLayoutKey,
  inspectorPlacement,
  PREVIEW_INSPECTOR_BREAKPOINT,
  PREVIEW_INSPECTOR_RAIL_WIDTH,
  PREVIEW_INSPECTOR_WIDTH,
} from "@/utils/previewLayout";
import { PreviewShell } from "../PreviewShell";
import { PreviewToolbarTitle } from "../PreviewChrome";

let panelWidth = 1000;
vi.mock("@/hooks/useElementWidth", () => ({
  useElementWidth: () => panelWidth,
}));

const WIDE = PREVIEW_INSPECTOR_BREAKPOINT + 200;
const NARROW = PREVIEW_INSPECTOR_BREAKPOINT - 100;

/** The three editing contexts, each with the slot content it passes to the shell. */
const CONTEXTS = [
  { name: "density", label: "Preview settings", toolbar: "Mode switch", inspector: "Density controls", viewport: "Heatmap" },
  { name: "material", label: "Material preview settings", toolbar: "Mode switch", inspector: "Material controls", viewport: "Material column" },
  { name: "prop", label: "Prop preview settings", toolbar: "Prop placement preview", inspector: "Prop controls", viewport: "Prop canvas" },
] as const;

function renderShell(context: (typeof CONTEXTS)[number]) {
  return render(
    <PreviewShell
      toolbar={<PreviewToolbarTitle>{context.toolbar}</PreviewToolbarTitle>}
      inspectorLabel={context.label}
      inspector={<button type="button">{context.inspector}</button>}
      viewport={<div>{context.viewport}</div>}
    />,
  );
}

beforeEach(() => {
  panelWidth = WIDE;
  usePreviewStore.setState({ viewMode: "preview", inspectorOpenFull: true, inspectorOpenSplit: false });
});

describe("previewLayout", () => {
  it("docks the inspector at the breakpoint and above, and before measuring", () => {
    expect(inspectorPlacement(PREVIEW_INSPECTOR_BREAKPOINT)).toBe("docked");
    expect(inspectorPlacement(0)).toBe("docked");
  });

  it("uses a drawer below the breakpoint", () => {
    expect(inspectorPlacement(PREVIEW_INSPECTOR_BREAKPOINT - 1)).toBe("drawer");
  });

  it("gives split its own remembered choice", () => {
    expect(inspectorLayoutKey("split")).toBe("split");
    expect(inspectorLayoutKey("preview")).toBe("full");
  });
});

describe.each(CONTEXTS)("PreviewShell, $name context", (context) => {
  it("wide: docks the inspector beside the viewport", () => {
    renderShell(context);
    const region = screen.getByRole("region", { name: context.label });
    expect(region.style.width).toBe(`${PREVIEW_INSPECTOR_WIDTH}px`);
    expect(screen.getByText(context.inspector)).toBeTruthy();
    expect(screen.getByText(context.viewport)).toBeTruthy();
    expect(screen.getByText(context.toolbar)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("narrow: keeps the viewport and opens the inspector as a drawer on request", () => {
    panelWidth = NARROW;
    renderShell(context);
    expect(screen.queryByRole("region", { name: context.label })).toBeNull();
    expect(screen.queryByText(context.inspector)).toBeNull();
    expect(screen.getByText(context.viewport)).toBeTruthy();

    const settings = screen.getByRole("button", { name: "Show preview settings" });
    fireEvent.click(settings);
    expect(screen.getByRole("dialog", { name: context.label })).toBeTruthy();
    expect(screen.getByText(context.inspector)).toBeTruthy();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(settings);
  });
});

describe("PreviewShell inspector state", () => {
  it("collapses to a rail and remembers it in the store", () => {
    renderShell(CONTEXTS[0]);
    fireEvent.click(screen.getByRole("button", { name: "Collapse preview settings" }));
    expect(usePreviewStore.getState().inspectorOpenFull).toBe(false);
    expect(screen.getByRole("region", { name: "Preview settings" }).style.width).toBe(`${PREVIEW_INSPECTOR_RAIL_WIDTH}px`);
  });

  it("keeps each layout's choice across a split change", () => {
    const { rerender } = renderShell(CONTEXTS[0]);
    fireEvent.click(screen.getByRole("button", { name: "Hide preview settings" }));
    expect(usePreviewStore.getState().inspectorOpenFull).toBe(false);

    usePreviewStore.setState({ viewMode: "split" });
    rerender(
      <PreviewShell toolbar={null} inspector={<button type="button">Density controls</button>} viewport={<div>Heatmap</div>} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Show preview settings" }));
    expect(usePreviewStore.getState().inspectorOpenSplit).toBe(true);

    usePreviewStore.setState({ viewMode: "preview" });
    expect(usePreviewStore.getState().inspectorOpenFull).toBe(false);
    usePreviewStore.setState({ viewMode: "split" });
    expect(usePreviewStore.getState().inspectorOpenSplit).toBe(true);
  });

  it("a narrow panel's drawer does not change the remembered choice", () => {
    panelWidth = NARROW;
    renderShell(CONTEXTS[0]);
    fireEvent.click(screen.getByRole("button", { name: "Show preview settings" }));
    expect(usePreviewStore.getState().inspectorOpenFull).toBe(true);
    expect(usePreviewStore.getState().inspectorOpenSplit).toBe(false);
  });
});
