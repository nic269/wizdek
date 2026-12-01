"use client";

import {
  Button,
  Check,
  ChevronsUpDown,
  IdentityChip,
  Input,
  Plus,
} from "@repo/design-system";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/design-system/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@repo/design-system/components/ui/dropdown-menu";
import {
  Field,
  FieldError,
  FieldLabel,
} from "@repo/design-system/components/ui/field";
import { useState } from "react";
import {
  type Organization,
  useActiveOrganization,
} from "../lib/active-organization";
import { useCreateOrganization } from "./use-create-organization";

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

export const organizationMeta = (organization: Organization) =>
  `${plural(organization.storeCount, "store")} · ${plural(organization.memberCount, "member")}`;

/** The sidebar line under the organization name: the user's role, then stores. */
const roleAndStores = (organization: Organization) =>
  `${organization.role ?? "Member"} · ${plural(organization.storeCount, "store")}`;

const CreateOrganizationDialog = ({
  onOpenChange,
  open,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => {
  const [name, setName] = useState("");
  const { create, error, isPending } = useCreateOrganization();
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-[420px]">
        <form
          className="flex min-h-0 flex-col"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await create(name)) {
              setName("");
              onOpenChange(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Create organization</DialogTitle>
            <DialogDescription>
              Stores, flows, saved queries and database connections all belong
              to an organization. You become its Owner.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <Field data-invalid={error ? true : undefined}>
              <FieldLabel htmlFor="new-organization-name">Name</FieldLabel>
              <Input
                aria-invalid={error ? true : undefined}
                autoFocus
                id="new-organization-name"
                onChange={(event) => setName(event.target.value)}
                placeholder="Organization name, e.g. wizloft"
                value={name}
              />
              {error ? <FieldError>{error}</FieldError> : null}
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button
              onClick={() => onOpenChange(false)}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
            <Button disabled={isPending} type="submit">
              {isPending ? "Creating…" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

/** The active organization at the top of the sidebar, with the others to switch to. */
export const OrganizationSwitcher = () => {
  const { isLoading, organization, organizations, setOrganizationId } =
    useActiveOrganization();
  const [creating, setCreating] = useState(false);

  if (isLoading && !organization) {
    return (
      <div className="bg-sidebar-field h-12 animate-pulse rounded-[10px] shadow-[0_0_0_1px_var(--border)]" />
    );
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={
                organization
                  ? `Switch organization, current: ${organization.name}`
                  : "Create an organization"
              }
              className="bg-sidebar-field text-sidebar-foreground hover:bg-sidebar-field h-auto w-full justify-start gap-2.5 rounded-[10px] border-0 p-2 text-left font-normal shadow-[0_0_0_1px_var(--border)] in-data-[collapsed=true]:justify-center in-data-[collapsed=true]:p-1.5"
              title="Switch organization"
              variant="outline"
            />
          }
        >
          {organization ? (
            <IdentityChip
              id={organization.id}
              name={organization.name}
              size={26}
              variant="organization"
            />
          ) : (
            <span className="bg-sidebar-hover text-sidebar-muted grid size-6 place-items-center rounded-md">
              <Plus className="size-3.5" />
            </span>
          )}
          <span className="flex min-w-0 flex-1 flex-col in-data-[collapsed=true]:hidden">
            <span className="truncate text-sm leading-4 font-[550]">
              {organization?.name ?? "No organization"}
            </span>
            <span className="text-faint truncate text-xs leading-4 tabular-nums">
              {organization
                ? roleAndStores(organization)
                : "Create one to start"}
            </span>
          </span>
          <ChevronsUpDown className="text-faint size-3.5 in-data-[collapsed=true]:hidden" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="w-60 p-1.5"
          sideOffset={6}
        >
          {organizations.length > 0 ? (
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-muted-foreground px-2 pt-2 pb-1.5 text-xs font-medium">
                Organizations
              </DropdownMenuLabel>
              {organizations.map((item) => (
                <DropdownMenuItem
                  className="gap-[9px] px-2 py-[7px]"
                  key={item.id}
                  onClick={() => {
                    if (item.id !== organization?.id) {
                      setOrganizationId(item.id);
                    }
                  }}
                >
                  <IdentityChip
                    id={item.id}
                    name={item.name}
                    size={22}
                    variant="organization"
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm leading-[1.2] font-medium">
                      {item.name}
                    </span>
                    <span className="text-muted-foreground truncate text-xs leading-[1.2]">
                      {organizationMeta(item)}
                    </span>
                  </span>
                  {item.id === organization?.id ? (
                    <Check aria-label="Active" className="size-3.5" />
                  ) : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          ) : null}
          {organizations.length > 0 ? <DropdownMenuSeparator /> : null}
          <DropdownMenuItem
            className="gap-[9px] px-2 py-[7px] text-sm font-medium"
            onClick={() => setCreating(true)}
          >
            <Plus className="size-[15px]" />
            Create organization
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CreateOrganizationDialog onOpenChange={setCreating} open={creating} />
    </>
  );
};
