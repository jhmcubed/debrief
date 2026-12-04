import { fireEvent, render, screen } from "@testing-library/react";
import { PaneHeight } from "../src/replay/ReplayPane";

/** The 3D pane's height (12/04/2026): stepped by the keys on its grip, kept in this browser, and given back to the fit. */
describe("the 3D pane's height", () => {
  beforeEach(() => localStorage.clear());

  it("grows and shrinks from the keys on its grip, and is kept", () => {
    const { container } = render(<PaneHeight><iframe title="x" /></PaneHeight>);
    const stage = container.querySelector(".replay-stage") as HTMLElement;
    const grip = screen.getByRole("separator", { name: "the 3D pane's height" });
    expect(stage.style.height).toBe("");
    fireEvent.keyDown(grip, { key: "ArrowDown" }); // (jsdom lays nothing out: from 0, clamped to the least)
    expect(stage.style.height).toBe("160px");
    fireEvent.keyDown(grip, { key: "ArrowDown", shiftKey: true });
    expect(stage.style.height).toBe("240px");
    fireEvent.keyDown(grip, { key: "ArrowUp" });
    expect(stage.style.height).toBe("220px");
    expect(localStorage.getItem("debrief:replay-h:wide")).toBe("220");
  });

  it("opens at the kept height, and a double-click gives back the first one", () => {
    localStorage.setItem("debrief:replay-h:wide", "500");
    const { container } = render(<PaneHeight><iframe title="x" /></PaneHeight>);
    const stage = container.querySelector(".replay-stage") as HTMLElement;
    expect(stage.style.height).toBe("500px");
    fireEvent.doubleClick(screen.getByRole("separator"));
    expect(stage.style.height).toBe("");
    expect(localStorage.getItem("debrief:replay-h:wide")).toBeNull();
  });

  it("ignores a kept height too small to be one", () => {
    localStorage.setItem("debrief:replay-h:wide", "12");
    const { container } = render(<PaneHeight><iframe title="x" /></PaneHeight>);
    expect((container.querySelector(".replay-stage") as HTMLElement).style.height).toBe("");
  });
});
