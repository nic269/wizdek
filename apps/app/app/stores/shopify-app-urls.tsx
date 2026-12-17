"use client";

import { CopyAction } from "@repo/design-system";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@repo/design-system/components/ui/accordion";

const settings = [
  {
    label: "App URL",
    path: "/shopify/app",
    hint: "Enable embedding so Shopify Admin can show this store’s connection status.",
  },
  {
    label: "Allowed redirection URLs",
    path: "/api/shopify/oauth/callback",
    hint: "Returns you to Wizdek after Shopify approval. Required for OAuth, optional for app credentials.",
  },
];

export function ShopifyAppUrls({ expanded = false }: { expanded?: boolean }) {
  return (
    <Accordion defaultValue={expanded ? ["urls"] : []}>
      <AccordionItem value="urls">
        <AccordionTrigger className="items-center text-[13px]">
          Shopify app URLs
        </AccordionTrigger>
        <AccordionContent className="flex flex-col gap-3">
          <p className="text-wz-fg-3 text-[13px]">
            In the Shopify Dev Dashboard, open your app’s version settings.
            Paste these URLs and release the version.
          </p>
          {settings.map(({ label, path, hint }) => {
            const url = new URL(path, process.env.NEXT_PUBLIC_APP_URL).href;
            return (
              <div className="flex flex-col gap-1.5" key={path}>
                <span className="text-[13px] font-medium">{label}</span>
                <div className="flex gap-1.5">
                  <code className="border-wz-active bg-wz-subtle text-wz-fg-3 flex min-h-9 min-w-0 flex-1 items-center rounded-[8px] border px-2.5 py-1 font-mono text-[12px] break-all">
                    {url}
                  </code>
                  <CopyAction
                    className="size-9"
                    iconOnly
                    label={`Copy ${label}`}
                    onCopy={() => navigator.clipboard.writeText(url)}
                    variant="secondary"
                  />
                </div>
                <p className="text-wz-fg-3 text-[12px]">{hint}</p>
              </div>
            );
          })}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
