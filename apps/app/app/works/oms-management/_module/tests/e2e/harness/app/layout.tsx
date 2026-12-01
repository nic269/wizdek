import { Toaster } from "@repo/design-system/components/ui/sonner";
import type { ReactNode } from "react";
import "../../../../../../../styles.css";

export default function HarnessLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
