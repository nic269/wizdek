"use client";

import {
  type AppShellPlacement,
  Check,
  ChevronsUpDown,
  cn,
  Input,
  LoaderCircle,
  Plus,
  RAIL_BUTTON,
  SHELL_GHOST,
  SHELL_POPUP,
  useCloseShellSheet,
} from "@repo/design-system";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@repo/design-system/components/ui/popover";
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

/** The line under an organization's name: the user's role, then stores. */
const roleAndStores = (organization: Organization) =>
  `${organization.role ?? "Member"} · ${plural(organization.storeCount, "store")}`;

/** Tile colours for organizations, picked from the id so each keeps its own. */
const TILES = [
  "bg-wz-accent-tint text-wz-accent-3",
  "bg-wz-green-tint text-wz-green-4",
  "bg-wz-amber-tint text-wz-amber-2",
  "bg-wz-fill text-wz-fg",
] as const;

const tileOf = (id: string) => {
  let hash = 0;
  for (const char of id) {
    hash = (hash * 31 + char.charCodeAt(0)) % 9973;
  }
  return TILES[hash % TILES.length];
};

export const OrganizationTile = ({
  organization,
  size,
}: {
  organization: Pick<Organization, "id" | "name">;
  size: 24 | 26 | 32;
}) => (
  <span
    aria-hidden="true"
    className={cn(
      "grid flex-none place-items-center font-semibold",
      size === 32 && "size-8 rounded-[8px] text-[13px]",
      size === 26 && "size-[26px] rounded-[7px] text-[12px]",
      size === 24 && "size-6 rounded-[6px] text-[11.5px]",
      tileOf(organization.id)
    )}
  >
    {organization.name.charAt(0).toUpperCase()}
  </span>
);

const ITEM =
  "flex w-full items-center gap-2.5 rounded-[8px] border-0 bg-transparent px-2 py-[7px] text-left text-[13px] text-wz-fg outline-none hover:bg-wz-active focus-visible:bg-wz-active";

const CreateForm = ({
  currentName,
  onDone,
}: {
  currentName: string;
  onDone: () => void;
}) => {
  const [name, setName] = useState("");
  const { clearError, create, error, isPending } = useCreateOrganization();
  const submit = async () => {
    if (!isPending && (await create(name))) {
      onDone();
    }
  };
  return (
    <div className="wz-up flex flex-col gap-2 px-1.5 pt-1.5 pb-1">
      <label className="flex flex-col gap-1.5">
        <span className="text-[12.5px] font-medium">New organization</span>
        <Input
          aria-invalid={error ? true : undefined}
          aria-label="Organization name"
          autoFocus
          className="h-8"
          onChange={(event) => {
            setName(event.target.value);
            clearError();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              submit();
            }
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              onDone();
            }
          }}
          placeholder="Organization name, e.g. wizloft"
          value={name}
        />
      </label>
      {error ? (
        <span className="text-wz-red-3 text-[12px]">{error}</span>
      ) : null}
      <span className="text-wz-fg-4 text-[12px]">
        You become its Owner. Stores and members stay in {currentName}.
      </span>
      <div className="flex justify-end gap-1.5">
        <button
          className={cn(
            SHELL_GHOST,
            "h-[30px] rounded-[7px] px-2.5 text-[13px]"
          )}
          onClick={onDone}
          type="button"
        >
          Cancel
        </button>
        <button
          aria-busy={isPending}
          className="border-wz-pri bg-wz-pri text-wz-on-pri hover:border-wz-pri-hover hover:bg-wz-pri-hover focus-visible:ring-wz-accent inline-flex h-[30px] min-w-24 items-center justify-center gap-1.5 rounded-[7px] border px-3 text-[13px] font-medium outline-none focus-visible:ring-2"
          disabled={isPending}
          onClick={submit}
          type="button"
        >
          {isPending ? (
            <span className="wz-swap gap-1.5">
              <LoaderCircle
                aria-hidden="true"
                className="size-3.5 animate-spin"
              />
              Creating…
            </span>
          ) : (
            <span className="wz-swap">Create</span>
          )}
        </button>
      </div>
    </div>
  );
};

/** The organization tile in the phone's top bar; the shell makes it the button. */
const BarTile = () => {
  const { isLoading, organization } = useActiveOrganization();
  if (isLoading && !organization) {
    return <span className="bg-wz-subtle size-8 animate-pulse rounded-[8px]" />;
  }
  if (!organization) {
    return (
      <>
        <span className="border-wz-border-3 text-wz-fg-3 grid size-8 flex-none place-items-center rounded-[8px] border border-dashed">
          <Plus aria-hidden="true" className="size-4" />
        </span>
        <span className="font-medium">Create an organization</span>
      </>
    );
  }
  return (
    <>
      <span className="sr-only">
        Switch organization, current {organization.name}, or open your account
      </span>
      <OrganizationTile organization={organization} size={32} />
      <span aria-hidden="true" className="flex min-w-0 flex-col leading-[1.2]">
        <span className="truncate font-medium">{organization.name}</span>
        <span className="text-wz-fg-4 truncate text-[12px]">
          {roleAndStores(organization)}
        </span>
      </span>
    </>
  );
};

const SHEET_ITEM =
  "flex w-full items-center gap-3 rounded-[10px] border-0 bg-transparent px-2.5 text-left text-wz-fg outline-none hover:bg-wz-active focus-visible:bg-wz-active";

/** The organizations at the top of the phone's account sheet. */
const SheetList = () => {
  const { organization, organizations, setOrganizationId } =
    useActiveOrganization();
  const closeSheet = useCloseShellSheet();
  const [creating, setCreating] = useState(false);
  return (
    <div aria-label="Organizations" className="flex flex-col" role="menu">
      <span className="text-wz-fg-4 px-2.5 pt-0.5 pb-1 text-[12px]">
        Organizations
      </span>
      {organizations.map((item) => {
        const selected = item.id === organization?.id;
        return (
          <button
            aria-checked={selected}
            className={cn(SHEET_ITEM, "h-[52px]")}
            key={item.id}
            onClick={() => {
              if (!selected) {
                setOrganizationId(item.id);
              }
              closeSheet();
            }}
            role="menuitemradio"
            type="button"
          >
            <OrganizationTile organization={item} size={32} />
            <span className="flex min-w-0 flex-1 flex-col leading-[1.3]">
              <span className="truncate font-medium">{item.name}</span>
              <span className="text-wz-fg-4 truncate text-[12.5px]">
                {roleAndStores(item)}
              </span>
            </span>
            {selected ? (
              <Check
                aria-hidden="true"
                className="size-[18px] flex-none stroke-2"
              />
            ) : null}
          </button>
        );
      })}
      {creating ? (
        <CreateForm
          currentName={organization?.name ?? "your current organization"}
          onDone={() => {
            setCreating(false);
            closeSheet();
          }}
        />
      ) : (
        <button
          className={cn(SHEET_ITEM, "h-11")}
          onClick={() => setCreating(true)}
          role="menuitem"
          type="button"
        >
          <span className="border-wz-border-3 text-wz-fg-3 grid size-8 flex-none place-items-center rounded-[8px] border border-dashed">
            <Plus aria-hidden="true" className="size-4 stroke-[1.75]" />
          </span>
          Create organization
        </button>
      )}
    </div>
  );
};

/** The sidebar or rail button, opening the organizations in a pop-up. */
const MenuSwitcher = ({ rail }: { rail: boolean }) => {
  const { isLoading, organization, organizations, setOrganizationId } =
    useActiveOrganization();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  if (isLoading && !organization) {
    return (
      <div
        className={cn(
          "bg-wz-subtle flex-none animate-pulse",
          rail ? "size-10 rounded-[10px]" : "h-11 rounded-[8px]"
        )}
      />
    );
  }

  const label = organization
    ? `Switch organization, current ${organization.name}`
    : "Create an organization";

  return (
    <Popover
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setCreating(false);
        }
      }}
      open={open}
    >
      <PopoverTrigger
        aria-label={
          rail && organization
            ? `${organization.name} · switch organization`
            : label
        }
        className={
          rail
            ? RAIL_BUTTON
            : "border-wz-line-2 text-wz-fg hover:bg-wz-hover data-popup-open:bg-wz-raised focus-visible:ring-wz-accent flex h-11 w-full flex-none items-center gap-2.5 rounded-[8px] border bg-transparent px-2 text-left outline-none focus-visible:ring-2"
        }
      >
        {organization ? (
          <OrganizationTile organization={organization} size={26} />
        ) : (
          <span className="border-wz-border-3 text-wz-fg-3 grid size-[26px] flex-none place-items-center rounded-[7px] border border-dashed">
            <Plus aria-hidden="true" className="size-3.5" />
          </span>
        )}
        {rail ? null : (
          <>
            <span className="flex min-w-0 flex-1 flex-col leading-[1.25]">
              <span className="truncate font-medium">
                {organization?.name ?? "No organization"}
              </span>
              <span className="text-wz-fg-4 truncate text-[12px]">
                {organization
                  ? roleAndStores(organization)
                  : "Create one to start"}
              </span>
            </span>
            <ChevronsUpDown
              aria-hidden="true"
              className="text-wz-fg-4 size-[15px] flex-none stroke-[1.75]"
            />
          </>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label="Organizations"
        className={cn(SHELL_POPUP, rail ? "w-[272px]" : "w-(--anchor-width)")}
        side={rail ? "right" : "bottom"}
        sideOffset={rail ? 11 : 6}
      >
        {organizations.length > 0 ? (
          <>
            <span className="text-wz-fg-4 px-2 pt-1.5 pb-1 text-[12px]">
              Organizations
            </span>
            {organizations.map((item) => {
              const selected = item.id === organization?.id;
              return (
                <button
                  aria-checked={selected}
                  className={ITEM}
                  key={item.id}
                  onClick={() => {
                    if (!selected) {
                      setOrganizationId(item.id);
                    }
                    setOpen(false);
                  }}
                  role="menuitemradio"
                  type="button"
                >
                  <OrganizationTile organization={item} size={24} />
                  <span className="flex min-w-0 flex-1 flex-col leading-[1.3]">
                    <span className="truncate font-medium">{item.name}</span>
                    <span className="text-wz-fg-4 text-[12px]">
                      {roleAndStores(item)}
                    </span>
                  </span>
                  {selected ? (
                    <Check
                      aria-hidden="true"
                      className="text-wz-fg size-[15px] flex-none stroke-[2.25]"
                    />
                  ) : null}
                </button>
              );
            })}
            <span
              aria-hidden="true"
              className="bg-wz-active mx-0.5 my-1 h-px"
            />
          </>
        ) : null}
        {creating ? (
          <CreateForm
            currentName={organization?.name ?? "your current organization"}
            onDone={() => {
              setCreating(false);
              setOpen(false);
            }}
          />
        ) : (
          <button
            className={ITEM}
            onClick={() => setCreating(true)}
            role="menuitem"
            type="button"
          >
            <span className="border-wz-border-3 text-wz-fg-3 grid size-6 flex-none place-items-center rounded-[6px] border border-dashed">
              <Plus aria-hidden="true" className="size-3.5 stroke-[1.75]" />
            </span>
            Create organization
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
};

/** The active organization, with the others to switch to, wherever the shell draws it. */
export const OrganizationSwitcher = ({
  placement,
}: {
  placement: AppShellPlacement;
}) => {
  if (placement === "bar") {
    return <BarTile />;
  }
  if (placement === "sheet") {
    return <SheetList />;
  }
  return <MenuSwitcher rail={placement === "rail"} />;
};
