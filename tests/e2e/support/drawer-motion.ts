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
        const sample = () => {
          if (!panel.isConnected) {
            return;
          }
          const rect = panel.getBoundingClientRect();
          const outside =
            panel.dataset.side === "left"
              ? -rect.left / rect.width
              : (rect.right - window.innerWidth) / rect.width;
          if (outside > 0.1 && outside < 0.9) {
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
