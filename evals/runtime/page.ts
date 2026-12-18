import assert from "node:assert/strict";
import { Window } from "happy-dom";

// Keep generated markup inert. Never navigate to the page or run its scripts.
export function checkPage(html: string, stylesheet?: string) {
  const window = new Window({
    settings: {
      disableJavaScriptFileLoading: true,
      disableIframePageLoading: true,
      enableJavaScriptEvaluation: false,
      enableCSSFileLoading: false,
      enableImageFileLoading: false,
    },
  });
  try {
    const template = window.document.createElement("template");
    template.innerHTML = html;
    const heading = template.content.querySelector("h1");
    assert.equal(
      heading?.textContent.trim(),
      "Hello",
      "Expected an h1 saying Hello",
    );
    if (stylesheet === undefined) return heading.style.color.toUpperCase();

    const links = template.content.querySelectorAll('link[rel~="stylesheet"]');
    assert(
      Array.from(links).some((link) =>
        ["style.css", "./style.css"].includes(link.getAttribute("href") ?? ""),
      ),
      "Missing style.css link",
    );
    const sheet = new window.CSSStyleSheet();
    sheet.replaceSync(stylesheet);
    const rules = Array.from(sheet.cssRules);
    assert(
      rules.some(
        (rule) =>
          rule instanceof window.CSSStyleRule &&
          rule.selectorText === "h1" &&
          /^(blue|#0000ff|#00f|rgb\(0,\s*0,\s*255\))$/i.test(rule.style.color),
      ),
      "Expected a blue h1 rule",
    );
    return undefined;
  } finally {
    window.close();
  }
}
