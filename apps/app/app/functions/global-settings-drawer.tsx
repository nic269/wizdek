"use client";

import { apiClient } from "@repo/api/client";
import { Button, X } from "@repo/design-system";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import { VariablesEditor } from "./variables-editor";

/** Settings shared by every function of the organization. */
export function GlobalSettingsDrawer({
  canManage,
  onOpenChange,
  open,
  organizationId,
}: {
  canManage: boolean;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  organizationId: string;
}) {
  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-[calc(100%_-_1rem)] data-[side=right]:sm:max-w-[480px]"
        showCloseButton={false}
        side="right"
      >
        <div className="border-border flex shrink-0 items-start gap-3 border-b px-5 pt-4 pb-3">
          <div className="min-w-0 flex-1">
            <SheetTitle className="text-base leading-[1.25] font-semibold">
              Global variables
            </SheetTitle>
            <SheetDescription>
              Shared by every function in this organization.
            </SheetDescription>
          </div>
          <Button
            aria-label="Close global settings"
            onClick={() => onOpenChange(false)}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            <X />
          </Button>
        </div>
        {/* Positioned, so hidden form inputs scroll with the drawer. */}
        <div className="relative min-h-0 flex-1 overflow-y-auto">
          <VariablesEditor
            canManage={canManage}
            intro={
              <p className="text-muted-foreground text-sm">
                A function's own variable with the same name takes the place of
                a global one.
              </p>
            }
            source={{
              list: async () =>
                (
                  await apiClient.functions.listGlobalEnvVars({
                    organizationId,
                  })
                ).data,
              queryKey: ["function-global-env-vars", organizationId],
              remove: (name) =>
                apiClient.functions.deleteGlobalEnvVar({
                  name,
                  organizationId,
                }),
              set: (name, value) =>
                apiClient.functions.setGlobalEnvVar({
                  name,
                  organizationId,
                  value,
                }),
            }}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
