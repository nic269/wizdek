import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShellLayout } from "../../app-shell-layout";
import { MetafieldsPanel } from "./metafields-panel";

export const metadata: Metadata = { title: "Metafields · Shopify" };

export default function MetafieldsPage() {
  return (
    <AppShellLayout width="full">
      <Suspense>
        <MetafieldsPanel />
      </Suspense>
    </AppShellLayout>
  );
}
