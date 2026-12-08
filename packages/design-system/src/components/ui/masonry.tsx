"use client";

import { Children, type ReactNode, useLayoutEffect, useRef } from "react";
import { cn } from "#lib/utils";

// Adapted from @react-bits/Masonry-TS-TW. Form cards have intrinsic heights
// instead of image aspect ratios, so measure them after assigning their width.
function place(heights: number[], size: number, gap: number, height: number) {
  let column = 0;
  let top = Number.POSITIVE_INFINITY;
  for (const [start, currentHeight] of heights.entries()) {
    if (currentHeight < top - 0.5) {
      top = currentHeight;
      column = start;
    }
  }
  heights[column] = top + height + gap;
  return { x: column * (size + gap), y: top };
}

export function Masonry({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) {
      return;
    }
    const cards = Array.from(
      root.querySelectorAll<HTMLElement>(":scope > div")
    );

    const layout = () => {
      const css = getComputedStyle(root);
      const columns = css.gridTemplateColumns.split(" ").length;
      if (columns < 2 || cards.length === 0) {
        delete root.dataset.positioned;
        root.style.removeProperty("height");
        return;
      }
      const gap = Number.parseFloat(css.columnGap) || 0;
      const size = (root.clientWidth - gap * (columns - 1)) / columns;
      root.style.setProperty("--masonry-width", `${size}px`);
      root.dataset.positioned = "";
      const heights = new Array<number>(columns).fill(0);
      const sizes = cards.map((card) => ({
        card,
        height: card.getBoundingClientRect().height,
      }));
      for (const { card, height } of sizes) {
        const { x, y } = place(heights, size, gap, height);
        card.style.setProperty("--masonry-x", `${x}px`);
        card.style.setProperty("--masonry-y", `${y}px`);
      }
      root.style.height = `${Math.max(...heights) - gap}px`;
    };

    layout();
    const observer = new ResizeObserver(layout);
    observer.observe(root);
    for (const card of cards) {
      observer.observe(card, { box: "border-box" });
    }
    window.addEventListener("resize", layout);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", layout);
    };
  }, [children]);

  return (
    <div
      className={cn(
        "group/masonry relative grid grid-cols-1 items-start",
        className
      )}
      ref={rootRef}
    >
      {Children.map(children, (child) =>
        child == null ? null : (
          <div className="min-w-0 group-data-[positioned]/masonry:absolute group-data-[positioned]/masonry:top-(--masonry-y) group-data-[positioned]/masonry:left-(--masonry-x) group-data-[positioned]/masonry:w-(--masonry-width)">
            {child}
          </div>
        )
      )}
    </div>
  );
}
