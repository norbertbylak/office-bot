// @vitest-environment happy-dom
import i18n from "i18next";
import { Tooltip } from "radix-ui";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import "../../i18n";
import { ProviderUsage } from "./ProviderUsage";

const cases = [
  {
    provider: "claude",
    windows: [{ period: "week", remaining: 78, resetsAt: null }],
  },
  {
    provider: "codex",
    windows: [{ period: "week", remaining: 92, resetsAt: null }],
  },
] as const;

it("reformats the same reset time when the app language changes with the tooltip open", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const originalLanguage = i18n.language;
  const reset = new Date(2027, 0, 15, 9);
  try {
    act(() =>
      root.render(
        <Tooltip.Provider>
          <ProviderUsage
            provider="codex"
            info={{
              version: "1.0",
              models: [],
              windows: [
                { period: "week", remaining: 93, resetsAt: reset.getTime() },
              ],
            }}
          />
        </Tooltip.Provider>,
      ),
    );
    act(() => host.querySelector("button")!.focus());
    for (const language of ["pl", "en"]) {
      await act(async () => {
        await i18n.changeLanguage(language);
      });
      const expected = reset.toLocaleString(language, {
        weekday: "short",
        hour: "numeric",
        minute: "2-digit",
      });
      expect(document.querySelector('[role="tooltip"]')?.textContent).toContain(
        expected,
      );
    }
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    await i18n.changeLanguage(originalLanguage);
  }
});

it("previews the hovered provider without a click and follows keyboard focus", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const card = () => document.querySelector('[role="tooltip"]');
  try {
    act(() =>
      root.render(
        <Tooltip.Provider>
          {cases.map((snapshot) => (
            <ProviderUsage
              key={snapshot.provider}
              provider={snapshot.provider}
              info={{
                version: "1.0",
                models: [],
                windows: [...snapshot.windows],
              }}
            />
          ))}
        </Tooltip.Provider>,
      ),
    );
    const claude = host.querySelector<HTMLButtonElement>(
      '[aria-label="Claude usage"]',
    )!;
    const codex = host.querySelector<HTMLButtonElement>(
      '[aria-label="ChatGPT usage"]',
    )!;

    expect(card()).toBeNull();
    await act(async () => {
      claude.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          pointerType: "mouse",
        }),
      );
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(card()?.textContent).toContain("78% left");
    act(() => codex.focus());
    expect(card()?.textContent).toContain("92% left");
    expect(claude.hasAttribute("aria-describedby")).toBe(false);
    act(() => codex.blur());
    expect(card()).toBeNull();
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
