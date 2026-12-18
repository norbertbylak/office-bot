// @vitest-environment happy-dom
import { Tooltip } from "radix-ui";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import "../../../i18n";
import {
  DraftContext,
  createDraftStore,
} from "../../../shared/workspace/drafts";
import { ProjectComposer } from "./ProjectComposer";

it("keeps an IME or multiline draft and sends exactly once on a plain Enter", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("officeBot", {
    saveDraft: vi.fn().mockResolvedValue(undefined),
  });
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const onSend = vi.fn().mockResolvedValue(undefined);
  try {
    act(() =>
      root.render(
        <DraftContext.Provider value={createDraftStore({}, vi.fn())}>
          <Tooltip.Provider>
            <ProjectComposer
              recipientName="Mira"
              modelPicker={null}
              files={[]}
              onChooseFiles={vi.fn()}
              onRemoveFile={vi.fn()}
              thread="sample"
              busy={false}
              onStop={() => undefined}
              onSend={onSend}
            />
          </Tooltip.Provider>
        </DraftContext.Provider>,
      ),
    );
    const input = host.querySelector("textarea")!;
    act(() => {
      // Use the native setter so React observes the following input event.
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )!.set!.call(input, " team ");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    function enter(options: KeyboardEventInit = {}) {
      act(() => {
        input.dispatchEvent(
          new KeyboardEvent("keydown", {
            bubbles: true,
            cancelable: true,
            key: "Enter",
            ...options,
          }),
        );
      });
    }
    enter({ isComposing: true });
    enter({ shiftKey: true });
    enter({ repeat: true });
    expect(onSend).not.toHaveBeenCalled();
    expect(input.value).toBe(" team ");
    await act(async () => {
      enter();
      enter();
      await Promise.resolve();
    });
    expect(onSend).toHaveBeenCalledExactlyOnceWith(
      "team",
      expect.any(String),
      [],
    );
    expect(input.value).toBe("");
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
