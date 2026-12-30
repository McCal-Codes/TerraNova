import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useUIStore } from "@/stores/uiStore";
import { BiomeMapLabelMenu } from "../biomeMapper/BiomeMapLabelMenu";

beforeEach(() => {
  useUIStore.getState().setBiomeMapLabels("numbers");
  useUIStore.getState().setShowBiomeMapKey(true);
});

const button = () => screen.getByRole("button", { name: "Key and labels" });

describe("BiomeMapLabelMenu", () => {
  it("is closed until asked for, and remembers both choices", () => {
    render(<BiomeMapLabelMenu />);
    expect(screen.queryByRole("radio")).toBeNull();
    fireEvent.click(button());
    expect((screen.getByRole("radio", { name: "Numbers" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Names" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Show key" }));
    expect(useUIStore.getState().biomeMapLabels).toBe("names");
    expect(useUIStore.getState().showBiomeMapKey).toBe(false);
    expect(localStorage.getItem("tn-biomeMapLabels")).toBe("names");
    expect(localStorage.getItem("tn-showBiomeMapKey")).toBe("false");
  });

  it("closes on Escape and gives the focus back to its button", () => {
    render(<BiomeMapLabelMenu />);
    fireEvent.click(button());
    fireEvent.keyDown(screen.getByRole("radio", { name: "Off" }), { key: "Escape" });
    expect(screen.queryByRole("radio")).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it("closes on a press outside", () => {
    render(<BiomeMapLabelMenu />);
    fireEvent.click(button());
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("radio")).toBeNull();
  });
});
