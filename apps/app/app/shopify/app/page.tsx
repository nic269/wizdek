import { BrandIcon, buttonVariants, ExternalLink } from "@repo/design-system";
import { headers } from "next/headers";
import { STATUS_LOOK } from "../../stores/store-labels";
import { launchHeader, launchSchema } from "./launch";

export const metadata = {
  title: "Store connection",
  referrer: "no-referrer",
} as const;

const messages = {
  CONNECTED: "You can manage this store in Wizdek.",
  DISCONNECTED: "Connect this store again in Wizdek to resume access.",
  PENDING: "Finish connecting this store in Wizdek.",
  RECONNECT_REQUIRED: "Open Wizdek to restore access to this store.",
};

export default async function ShopifyAppPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = (await headers()).get(launchHeader);
  const launch = raw ? launchSchema.nullable().parse(JSON.parse(raw)) : null;
  const look = launch ? STATUS_LOOK[launch.status] : null;
  let href = "/stores";
  if (launch?.resume) {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(await searchParams)) {
      if (typeof value === "string") {
        query.set(name, value);
      }
    }
    href = `/stores/oauth/callback?${query}`;
  }
  return (
    <main className="bg-wz-bg text-wz-fg grid min-h-svh place-items-center p-5">
      <section className="border-wz-border bg-wz-surface w-full max-w-[420px] min-w-0 rounded-2xl border p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-2.5 text-xl font-semibold tracking-tight">
          <span className="bg-wz-pri text-wz-on-pri grid size-9 place-items-center rounded-[9px]">
            <BrandIcon size={24} />
          </span>
          Wizdek
        </div>
        <div className="border-wz-line-2 my-6 space-y-2 border-t pt-6">
          {launch ? (
            <p className="text-wz-fg-3 text-sm wrap-anywhere">{launch.shop}</p>
          ) : null}
          <h1 className="flex items-center gap-2.5 text-lg font-semibold">
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: look?.dot ?? "var(--wz-dim)" }}
            />
            {look?.label ?? "Check connection in Wizdek"}
          </h1>
          <p className="text-wz-fg-3 text-sm leading-6">
            {launch
              ? messages[launch.status]
              : "We couldn’t verify this session. Reopen the app in Shopify Admin or check Stores in Wizdek."}
          </p>
        </div>
        <a
          className={buttonVariants({ size: "lg", className: "w-full" })}
          href={href}
          rel="noopener noreferrer"
          target="_blank"
        >
          {launch?.resume ? "Continue in Wizdek" : "Open Wizdek"}{" "}
          <ExternalLink aria-hidden="true" />
        </a>
      </section>
    </main>
  );
}
