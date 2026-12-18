// @vitest-environment happy-dom
import { act, useImperativeHandle } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import "../../../i18n";
import { OfficeFloor } from "./OfficeFloor";
import type { ScreenPoint } from "../camera";
import type { PetInteraction } from "../petInteraction";

interface SceneStubProps {
  pan: ScreenPoint;
  interaction: PetInteraction;
}

vi.mock("../scene/OfficeScene", () => ({
  OfficeScene: function OfficeScene({ pan, interaction }: SceneStubProps) {
    useImperativeHandle(interaction.picker, () => (point) => ({
      id: point.x < 100 ? "ada" : "mira",
      yaw: 0,
      pitch: -0.5,
    }));

    return (
      <output>
        {pan.x},{pan.y}
      </output>
    );
  },
}));
vi.mock("./ZoomControls", () => ({ ZoomControls: () => null }));

it("stops panning after release, cancellation, or a move with no button held", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  const openChat = vi.fn();
  try {
    act(() =>
      root.render(
        <OfficeFloor
          onOpenChat={openChat}
          office={{ teams: [], assignments: [] }}
        />,
      ),
    );
    const surface = host.querySelector<HTMLDivElement>('[role="application"]')!;
    const captured = new Set<number>();
    surface.setPointerCapture = (id) => {
      captured.add(id);
    };
    surface.releasePointerCapture = (id) => {
      captured.delete(id);
    };
    surface.hasPointerCapture = (id) => captured.has(id);

    function pointer(type: string, x: number, buttons: number) {
      act(() => {
        surface.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            isPrimary: true,
            pointerId: 1,
            button: 0,
            buttons,
            clientX: x,
          }),
        );
      });
    }

    for (const endEvent of ["pointerup", "pointercancel", "pointermove"]) {
      const start = Number(
        host.querySelector("output")!.textContent.split(",")[0],
      );
      pointer("pointerdown", 50, 1);
      pointer("pointermove", 70, 1);
      expect(host.querySelector("output")!.textContent).toBe(`${start + 20},0`);
      pointer(endEvent, 110, 0);
      expect(captured.size).toBe(0);
      pointer("pointermove", 150, 0);
      expect(host.querySelector("output")!.textContent).toBe(`${start + 20},0`);
    }
    pointer("pointerdown", 50, 1);
    pointer("pointermove", 75, 1);
    pointer("pointerup", 50, 0);
    pointer("pointerdown", 99, 1);
    pointer("pointerup", 101, 0);
    expect(openChat).not.toHaveBeenCalled();
    pointer("pointerdown", 50, 1);
    pointer("pointerup", 52, 0);
    expect(openChat).toHaveBeenCalledExactlyOnceWith("ada");
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it("tracks the current name on hover and job title without exposing seat groups, permissions or instructions", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  const seat = { teamId: "internal", bay: 0, avatarIndex: 0 };
  function render(name: string, jobTitle = "") {
    act(() =>
      root.render(
        <OfficeFloor
          onOpenChat={vi.fn()}
          office={{
            teams: [seat.teamId],
            assignments: [
              {
                ...seat,
                slot: 0,
                agent: {
                  id: "ada",
                  name,
                  jobTitle,
                  instructions: "Review changes",
                },
              },
              {
                ...seat,
                slot: 1,
                agent: { id: "mira", name: "Mira", role: "manager" },
              },
            ],
          }}
        />,
      ),
    );
  }
  try {
    render("Ada");
    const surface = host.querySelector('[role="application"]')!;
    const tooltip = () => host.querySelector('[role="tooltip"]')?.textContent;
    function move(clientX: number) {
      act(() => {
        surface.dispatchEvent(
          new PointerEvent("pointermove", { bubbles: true, clientX }),
        );
      });
    }
    move(50);
    expect(tooltip()).toBe("Ada");
    render("Juan", "Software Developer");
    expect(tooltip()).toBe("JuanSoftware Developer");
    render("Juan");
    expect(tooltip()).toBe("Juan");
    move(150);
    expect(tooltip()).toBe("Mira");
    act(() => {
      surface.dispatchEvent(new PointerEvent("pointerout", { bubbles: true }));
    });
    expect(tooltip()).toBeUndefined();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
