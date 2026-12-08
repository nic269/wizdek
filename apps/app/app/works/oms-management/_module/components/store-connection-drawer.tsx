"use client";

import {
  Button,
  CopyAction,
  ExternalLink,
  StatusBadge,
} from "@repo/design-system";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@repo/design-system/components/ui/input-group";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import { useState } from "react";
import type { PublicProfile } from "../lib/contracts";
import { storeForm } from "../lib/store-connection";
import { AccountSelect } from "./account-select";
import { CheckboxField, ChoiceSelect, FormField, TextField } from "./oms-ui";
import { OperationButton } from "./operation-controls";

import { connectionMethods, StoreMethodPicker } from "./store-method-picker";
import { StoreSecretRow } from "./store-secret-row";

export interface StoreSummary {
  accountId: string;
  connectionMode: string;
  customAppClientId: string | null;
  hasAccessToken: boolean;
  hasWebhookSignature: boolean;
  id: string;
  name: string;
  orderPrefix: string | null;
  shopDomain: string;
  status: string;
  updatedAt: string;
}

const SHOP_SUFFIX = ".myshopify.com";
const SHOP_SUFFIX_PATTERN = /\.myshopify\.com$/i;
function ShopDomainField({
  domain,
  onChange,
  editing,
}: {
  domain: string;
  onChange: (value: string) => void;
  editing: boolean;
}) {
  const id = "connection-shop-domain";
  if (editing) {
    return <TextField id={id} label="Shop domain" readOnly value={domain} />;
  }
  return (
    <FormField id={id} label="Shop domain">
      <InputGroup>
        <InputGroupInput
          aria-describedby="connection-domain-suffix"
          autoCapitalize="none"
          autoComplete="off"
          className="font-mono text-[13px]"
          id={id}
          onChange={(event) =>
            onChange(event.target.value.trim().replace(SHOP_SUFFIX_PATTERN, ""))
          }
          placeholder="your-store"
          spellCheck={false}
          value={domain}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupText
            className="font-mono text-[13px]"
            id="connection-domain-suffix"
          >
            {SHOP_SUFFIX}
          </InputGroupText>
        </InputGroupAddon>
      </InputGroup>
    </FormField>
  );
}
const usesAppCredentials = (method: string) =>
  method === "custom" || method === "exchange";
function connectionPayload({
  store,
  domain,
  name,
  prefix,
  method,
  token,
  clientId,
  secret,
  clearSignature,
  signature,
}: {
  store: StoreSummary | undefined;
  domain: string;
  name: string;
  prefix: string;
  method: string;
  token: string;
  clientId: string;
  secret: string;
  clearSignature: boolean;
  signature: string;
}) {
  const normalized = domain.trim().toLowerCase();
  const shopDomain = `${normalized}${SHOP_SUFFIX}`;
  return {
    name,
    orderPrefix: prefix,
    method,
    ...(store ? { storeId: store.id } : { shopDomain }),
    ...(method === "token" ? { accessToken: token } : {}),
    ...(usesAppCredentials(method) ? { clientId, clientSecret: secret } : {}),
    ...(clearSignature || signature.trim()
      ? { webhookSignature: clearSignature ? "" : signature }
      : {}),
  };
}
function canReview(
  store: StoreSummary | undefined,
  payload: ReturnType<typeof connectionPayload>,
  account: string,
  replacingSignature: boolean
) {
  if (!(account && storeForm(!store).safeParse(payload).success)) {
    return false;
  }
  if (replacingSignature && payload.webhookSignature === undefined) {
    return false;
  }
  return (
    !store ||
    payload.method !== "keep" ||
    payload.webhookSignature !== undefined ||
    payload.name !== store.name ||
    payload.orderPrefix !== (store.orderPrefix ?? "")
  );
}
function ConnectionHeader({ store }: { store: StoreSummary | undefined }) {
  return (
    <SheetHeader className="border-wz-line-2 gap-1 border-b px-5 pt-[18px] pb-4">
      {store ? (
        <>
          <div className="flex items-center gap-2 pr-8">
            <SheetTitle className="truncate">{store.name}</SheetTitle>
            <StatusBadge
              className="h-[22px] gap-1.5 px-2 text-[12px]"
              status={store.status}
              tone={store.status === "DEGRADED" ? "warning" : undefined}
            />
          </div>
          <div className="flex items-center gap-1">
            <SheetDescription className="truncate font-mono text-[12.5px]">
              {store.shopDomain}
            </SheetDescription>
            <CopyAction
              className="size-6"
              iconOnly
              label="Copy domain"
              onCopy={() => navigator.clipboard.writeText(store.shopDomain)}
              variant="ghost"
            />
            <a
              aria-label="Open Shopify Admin"
              className="text-wz-fg-3 hover:bg-wz-hover hover:text-wz-fg grid size-6 shrink-0 place-items-center rounded-[6px]"
              href={`https://${store.shopDomain}/admin`}
              rel="noopener noreferrer"
              target="_blank"
              title="Open Shopify Admin"
            >
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
          </div>
        </>
      ) : (
        <>
          <SheetTitle>Add store connection</SheetTitle>
          <SheetDescription>
            Connect a Shopify store to an OMS account.
          </SheetDescription>
        </>
      )}
    </SheetHeader>
  );
}
export function StoreConnectionDrawer({
  profile,
  store,
  setDirty,
  onClose,
}: {
  profile: PublicProfile;
  store: StoreSummary | undefined;
  setDirty: (dirty: boolean) => void;
  onClose: () => void;
}) {
  const [account, setAccount] = useState(store?.accountId ?? "");
  const [name, setName] = useState(store?.name ?? "");
  const [domain, setDomain] = useState(store?.shopDomain ?? "");
  const [prefix, setPrefix] = useState(store?.orderPrefix ?? "");
  const [signature, setSignature] = useState("");
  const [clearSignature, setClearSignature] = useState(false);
  const [method, setMethod] = useState(store ? "keep" : "token");
  const [token, setToken] = useState("");
  const [clientId, setClientId] = useState(store?.customAppClientId ?? "");
  const [secret, setSecret] = useState("");
  const [replaceSignature, setReplaceSignature] = useState(false);
  const writable =
    profile.writable && profile.capabilities.includes("settings:write");
  function pickMethod(value: string) {
    setMethod(value);
    setToken("");
    setSecret("");
    setDirty(true);
  }
  const payload = connectionPayload({
    store,
    domain,
    name,
    prefix,
    method,
    token,
    clientId,
    secret,
    clearSignature,
    signature,
  });
  const valid = canReview(store, payload, account, replaceSignature);
  return (
    <Sheet
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      open
    >
      <SheetContent
        className={
          store
            ? "gap-0 p-0 data-[side=right]:w-[min(520px,calc(100%-16px))]"
            : "gap-0 p-0"
        }
        showCloseButton
        side="right"
      >
        <ConnectionHeader store={store} />
        <SheetBody
          className="flex flex-col gap-[18px] px-5 pt-[18px] pb-6"
          onChange={() => setDirty(true)}
        >
          <fieldset
            className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0"
            disabled={!writable}
          >
            {store ? null : (
              <>
                <StoreMethodPicker onChange={pickMethod} value={method} />
                <AccountSelect
                  id="new-store-account"
                  onValueChange={(v) => {
                    setAccount(v);
                    setDirty(true);
                  }}
                  profile={profile}
                  value={account}
                />
              </>
            )}
            <TextField
              id="connection-store-name"
              label="Store name"
              maxLength={255}
              onChange={(e) => setName(e.target.value)}
              value={name}
            />
            <ShopDomainField
              domain={domain}
              editing={!!store}
              onChange={setDomain}
            />
            <TextField
              description="Letters only, for example EVIHK."
              id="connection-prefix"
              label="Order prefix (optional)"
              maxLength={64}
              onChange={(e) => setPrefix(e.target.value.toUpperCase())}
              value={prefix}
            />
            {store && writable ? (
              <ChoiceSelect
                choices={[
                  { value: "keep", label: "Keep current credentials" },
                  ...connectionMethods,
                ]}
                id="connection-method"
                label="Connection method"
                onValueChange={pickMethod}
                value={method}
              />
            ) : null}
            {!store && method === "token" && (
              <TextField
                autoComplete="new-password"
                description="Use the token already issued for this shop. Wizdek verifies it directly with Shopify."
                id="connection-token"
                label="Admin API access token"
                onChange={(e) => setToken(e.target.value)}
                type="password"
                value={token}
              />
            )}
            {usesAppCredentials(method) && (
              <>
                <TextField
                  id="connection-client-id"
                  label="Client ID"
                  onChange={(e) => setClientId(e.target.value)}
                  value={clientId}
                />
                <TextField
                  autoComplete="new-password"
                  description={
                    method === "custom"
                      ? "Save as pending, then finish the custom app installation in OMS using its connection key. Saving replaces the current OMS credentials."
                      : "Use an installed app owned by the shop’s organization. Repeat the exchange when the issued token expires."
                  }
                  id="connection-secret"
                  label="Client secret"
                  onChange={(e) => setSecret(e.target.value)}
                  type="password"
                  value={secret}
                />
              </>
            )}
            {method === "hub" && (
              <p className="text-wz-fg-3 text-sm">
                Save as pending and finish installation in OMS. Any current
                access token for this store will be revoked in OMS.
              </p>
            )}
          </fieldset>
          {store ? (
            <div className="border-wz-line-2 flex flex-col gap-3.5 border-t pt-3.5">
              <StoreSecretRow
                field="token"
                onChange={setToken}
                onKeep={() => pickMethod("keep")}
                onReplace={() => pickMethod("token")}
                profile={profile}
                replacing={method === "token"}
                store={store}
                value={token}
              />
              <StoreSecretRow
                disabled={clearSignature}
                field="signature"
                onChange={setSignature}
                onKeep={() => {
                  setSignature("");
                  setClearSignature(false);
                  setReplaceSignature(false);
                }}
                onReplace={() => setReplaceSignature(true)}
                profile={profile}
                replacing={replaceSignature}
                store={store}
                value={signature}
              >
                {Boolean(store.hasWebhookSignature) && (
                  <CheckboxField
                    checked={clearSignature}
                    id="clear-store-signature"
                    label="Clear saved webhook signature"
                    onCheckedChange={(v) => {
                      setClearSignature(!!v);
                      setDirty(true);
                    }}
                  />
                )}
              </StoreSecretRow>
            </div>
          ) : (
            <TextField
              autoComplete="new-password"
              id="connection-signature"
              label="Webhook signature (optional)"
              onChange={(e) => setSignature(e.target.value)}
              type="password"
              value={signature}
            />
          )}
        </SheetBody>
        <SheetFooter className="bg-wz-subtle border-wz-active p-4">
          <Button onClick={onClose} variant="secondary">
            Cancel
          </Button>
          <OperationButton
            accountId={account}
            action={store ? "shopify.store.update" : "shopify.store.create"}
            disabled={!valid}
            expectedVersion={store?.updatedAt ?? null}
            label={store ? "Review changes" : "Review connection"}
            onComplete={onClose}
            payload={payload}
            profile={profile}
            toastErrorsOnly
          />
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
