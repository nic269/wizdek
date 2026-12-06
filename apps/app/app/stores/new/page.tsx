import { redirect } from "next/navigation";

const KEPT = ["shop", "environment", "app"] as const;

/** Connecting happens in a drawer on the Stores page; old links land there. */
export default async function ConnectStorePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const method = typeof query.method === "string" ? query.method : "token";
  const params = new URLSearchParams({ connect: method });
  for (const key of KEPT) {
    const value = query[key];
    if (typeof value === "string" && value) {
      params.set(key, value);
    }
  }
  redirect(`/stores?${params.toString()}`);
}
