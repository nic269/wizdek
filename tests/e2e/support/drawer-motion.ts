import type { Page } from "@playwright/test";

export function observeDrawerSlides(page: Page) {
  return page.evaluateHandle(() => {
    const observed: string[] = [];
    document.addEventListener(
      "transitionrun",
      (event) => {
        const panel = event.target;
        if (
          event.propertyName !== "translate" ||
          !(panel instanceof HTMLElement) ||
          panel.dataset.slot !== "sheet-content"
        ) {
          return;
        }
        const direction = panel.hasAttribute("data-ending-style")
          ? "close"
          : "open";
        // Mid-transition the panel is still shifted toward the edge it
        // opens from: the right drawer by up to 24px, the menu by its width.
        const sample = () => {
          if (!panel.isConnected) {
            return;
          }
          // The layout position ignores the translate; the box does not.
          const offset = panel.getBoundingClientRect().left - panel.offsetLeft;
          const towardEdge = panel.dataset.side === "left" ? -offset : offset;
          if (towardEdge > 2) {
            observed.push(direction);
          } else if (panel.getAnimations().length) {
            requestAnimationFrame(sample);
          }
        };
        requestAnimationFrame(sample);
      },
      true
    );
    return observed;
  });
}
