"use client";

import type { ComponentProps } from "react";
import { Search } from "../icons";
import { cn } from "../lib/cn";
import { InputGroup, InputGroupAddon, InputGroupInput } from "./ui/input-group";

/**
 * A search box: the shared input with a magnifier in front. `className`
 * sizes the box; every other prop goes to the input, which needs an
 * accessible name (`aria-label` or a label pointing at its `id`).
 */
export const SearchInput = ({
  className,
  ...props
}: Omit<ComponentProps<typeof InputGroupInput>, "type">) => (
  <InputGroup className={cn("h-9 max-xl:h-10", className)}>
    <InputGroupAddon>
      <Search aria-hidden="true" className="size-[15px]" />
    </InputGroupAddon>
    <InputGroupInput type="search" {...props} />
  </InputGroup>
);
