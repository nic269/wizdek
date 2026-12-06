"use client";

import { useQuery } from "@tanstack/react-query";
import { execute } from "./metafields-api";

export interface Resource {
  label: string;
  /** One of them, in lower case: "product variant". */
  one: string;
  ownerType: string;
  slug: string;
}

/** The resources that can hold metafields, grouped as in the sidebar. */
export const RESOURCE_GROUPS: readonly {
  label: string;
  items: readonly Resource[];
}[] = [
  {
    items: [
      {
        label: "Products",
        one: "product",
        ownerType: "PRODUCT",
        slug: "product",
      },
      {
        label: "Product variants",
        one: "product variant",
        ownerType: "PRODUCTVARIANT",
        slug: "variant",
      },
      {
        label: "Collections",
        one: "collection",
        ownerType: "COLLECTION",
        slug: "collection",
      },
      {
        label: "Customers",
        one: "customer",
        ownerType: "CUSTOMER",
        slug: "customer",
      },
      { label: "Orders", one: "order", ownerType: "ORDER", slug: "order" },
      {
        label: "Draft orders",
        one: "draft order",
        ownerType: "DRAFTORDER",
        slug: "draft-order",
      },
    ],
    label: "Commerce",
  },
  {
    items: [
      { label: "Pages", one: "page", ownerType: "PAGE", slug: "page" },
      { label: "Blogs", one: "blog", ownerType: "BLOG", slug: "blog" },
      {
        label: "Blog posts",
        one: "blog post",
        ownerType: "ARTICLE",
        slug: "article",
      },
    ],
    label: "Content",
  },
  {
    items: [
      { label: "Shop", one: "shop", ownerType: "SHOP", slug: "shop" },
      {
        label: "Locations",
        one: "location",
        ownerType: "LOCATION",
        slug: "location",
      },
      {
        label: "Companies",
        one: "company",
        ownerType: "COMPANY",
        slug: "company",
      },
      {
        label: "Company locations",
        one: "company location",
        ownerType: "COMPANY_LOCATION",
        slug: "company-location",
      },
    ],
    label: "Store",
  },
];

export const RESOURCES: readonly Resource[] = RESOURCE_GROUPS.flatMap(
  (group) => group.items
);

const [FIRST_RESOURCE] = RESOURCES as [Resource, ...Resource[]];

/** The resource a `?resource=` value names; Products when it names none. */
export const resourceBySlug = (slug: string | null | undefined): Resource =>
  RESOURCES.find((item) => item.slug === slug) ?? FIRST_RESOURCE;

/** Definitions counted per resource page; more than this reads "250+". */
const COUNT_LIMIT = 250;

const ALIAS_PATTERN = /-/g;
const aliasOf = (resource: Resource) =>
  `r_${resource.slug.replace(ALIAS_PATTERN, "_")}`;

const COUNTS = `query DefinitionCounts {
${RESOURCES.map(
  (resource) =>
    `  ${aliasOf(resource)}: metafieldDefinitions(ownerType: ${resource.ownerType}, first: ${COUNT_LIMIT}) { nodes { id } pageInfo { hasNextPage } }`
).join("\n")}
}`;

type CountsResponse = Record<
  string,
  { nodes: { id: string }[]; pageInfo: { hasNextPage: boolean } }
>;

/** "12", or "250+" when Shopify has more than one page of them. */
export type ResourceCounts = Record<string, string>;

export const resourceCountsKey = (storeId: string | null) => [
  "metafield-definition-counts",
  storeId,
];

/** How many definitions each resource has on a store, in one request. */
export const useResourceCounts = (storeId: string | null) =>
  useQuery({
    enabled: Boolean(storeId),
    queryFn: async (): Promise<ResourceCounts> => {
      const data = await execute<CountsResponse>(storeId ?? "", COUNTS);
      return Object.fromEntries(
        RESOURCES.map((resource) => {
          const page = data[aliasOf(resource)];
          const count = page?.nodes.length ?? 0;
          return [
            resource.slug,
            page?.pageInfo.hasNextPage ? `${count}+` : String(count),
          ];
        })
      );
    },
    queryKey: resourceCountsKey(storeId),
    staleTime: 60_000,
  });

/** The metafields page for a store and resource. */
export const metafieldsHref = (storeId: string | null, slug: string) => {
  const params = new URLSearchParams();
  if (storeId) {
    params.set("store", storeId);
  }
  params.set("resource", slug);
  return `/shopify/metafields?${params.toString()}`;
};
