import {
  Box,
  choiceCard,
  cn,
  ExternalLink,
  KeyRound,
} from "@repo/design-system";

export const connectionMethods = [
  {
    value: "token",
    label: "Admin API access token",
    description: "Connect one shop with a token you already have.",
    icon: KeyRound,
  },
  {
    value: "exchange",
    label: "App credentials",
    description: "Exchange a client ID and secret for an access token.",
    icon: Box,
  },
  {
    value: "custom",
    label: "Custom app install",
    description: "Finish installing your own app in OMS.",
    icon: ExternalLink,
  },
  {
    value: "hub",
    label: "OMS hub app",
    description: "Connect through the hub app assigned to this shop.",
    icon: ExternalLink,
  },
];
export function StoreMethodPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className="mb-2 text-[13px] font-medium">
        How do you want to connect?
      </legend>
      {connectionMethods.map(
        ({ value: method, label, description, icon: Icon }) => (
          <button
            aria-pressed={method === value}
            className={cn(
              choiceCard(method === value),
              "text-wz-fg flex w-full items-start gap-3 rounded-[10px] px-3.5 py-3 text-left"
            )}
            key={method}
            onClick={() => onChange(method)}
            type="button"
          >
            <span
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-[8px]",
                method === value
                  ? "text-wz-accent-3 bg-wz-active"
                  : "bg-wz-line-2 text-wz-fg-3"
              )}
            >
              <Icon className="size-4" />
            </span>
            <span className="flex flex-1 flex-col gap-0.5">
              <span className="font-medium">{label}</span>
              <span className="text-wz-fg-3 text-[13px]">{description}</span>
            </span>
            <span
              aria-hidden
              className={cn(
                "mt-1 grid size-4 shrink-0 place-items-center rounded-full border",
                method === value ? "border-wz-accent" : "border-wz-line-2"
              )}
            >
              {method === value && (
                <span className="bg-wz-accent size-2 rounded-full" />
              )}
            </span>
          </button>
        )
      )}
    </fieldset>
  );
}
