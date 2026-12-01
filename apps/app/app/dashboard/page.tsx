import { getCurrentSession } from "@repo/auth/session";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Image from "next/image";
import { redirect } from "next/navigation";
import { AppShellLayout } from "../app-shell-layout";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const session = await getCurrentSession(await headers());

  if (!session) {
    redirect("/sign-in");
  }

  const name = session.user.name.trim();

  return (
    <AppShellLayout>
      <section className="@container flex min-h-[55svh] flex-col items-center justify-center gap-8 text-center">
        <h1 className="font-semibold text-xl">
          {name ? `Hello, ${name}!` : "Hello!"}
        </h1>
        <picture className="block w-full max-w-3xl">
          <source
            media="(prefers-reduced-motion: reduce)"
            srcSet="/dashboard-welcome.svg#still"
          />
          <Image
            alt="Shopify stores exchange data with Wizdek for GraphQL, Flows and Functions."
            className="@min-[490px]:aspect-[48/19] aspect-[12/13] h-auto w-full max-w-3xl"
            height={304}
            loading="eager"
            sizes="(max-width: 768px) 100vw, 768px"
            src="/dashboard-welcome.svg"
            width={768}
          />
        </picture>
      </section>
    </AppShellLayout>
  );
}
