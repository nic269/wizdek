# Connecting Shopify stores

Stores belong to an organization. Anyone with the `stores:read` permission sees them; connecting, editing, disconnecting and deleting need `stores:manage`, which Owners and Admins have by default. Use the organization switcher at the top of the sidebar to choose which organization you are working in.

## Connecting a store

Open **Stores → Connect store**. Enter the shop name, its `.myshopify.com` domain or an admin URL such as `https://admin.shopify.com/store/example`. Check the app, the Shopify organization choice and the environment before continuing. New stores default to Production in the drawer. **Advanced** lets you set a display name for one store.

Wizdek selects the previous app for a known store or the only saved app in the workspace. If several apps are available, choose one by name. You can register an existing Shopify app right here using its client ID and secret. This saves the app in the workspace before connecting, even when the next step fails. The optional app name is under **Advanced**. A matching client ID offers the saved app and never replaces its secret. Manage or rotate saved credentials under **Stores → Shopify apps**. You still need to create the app itself in the [Shopify Dev Dashboard](https://dev.shopify.com/dashboard).

| Choice | When to use it | Next step |
|---|---|---|
| Same organization | The app and shop belong to the same Shopify organization and the app is installed | Choose **Connect store**. Wizdek uses [client credentials](https://shopify.dev/docs/apps/build/authentication-authorization/client-credentials-grant) and verifies the granted scopes. |
| Different organizations | A customer’s shop uses an app owned by a different Shopify organization | Set up the app for [custom distribution](https://shopify.dev/docs/apps/launch/distribution/select-distribution-method) and follow the Shopify approval steps below. |
| Advanced → Use an existing Admin API token | You already have a valid token from an existing app | Paste it and choose **Connect store**. Pasted tokens cannot renew automatically. |

Your Wizdek workspace and Shopify collaborator permissions do not determine Shopify organization ownership. The selector uses previous connections as a suggestion. Change it if necessary.

For several shops that share the app’s organization, select **Add multiple** or paste several domains. Wizdek removes duplicates and submits batches of up to ten. Each shop is verified independently. Failed or unconfirmed domains stay in the form. Check results after network errors before retrying.

## Shopify app URLs

In **Stores → Shopify apps → Register a Shopify app** or **Connect store → Add another app**, expand **Shopify app URLs**. Copy the values from your Wizdek environment. In the [Shopify Dev Dashboard](https://dev.shopify.com/dashboard), select your app, create a version, enable embedding in Shopify Admin and release the version with these settings.

| Setting | Wizdek production | Purpose |
|---|---|---|
| App URL | `https://tools.wizloft.dev/shopify/app` | Shopify loads this page when someone opens the app in Admin. |
| Allowed redirection URLs | `https://tools.wizloft.dev/api/shopify/oauth/callback` | Shopify checks the OAuth return address against this list before sending the approval result to Wizdek. |

Use the exact address shown, including the protocol and path. Client credentials work without an OAuth redirect. If an existing test app uses the callback as its App URL, change its App URL to the page above after deployment.

The embedded page shows the saved connection status for the signed Shopify session. It never calls the Admin API to test credentials. **Open Wizdek** opens Stores in a separate tab.

An expired session, an unknown app or multiple matching workspaces show a neutral message. Reopen the app from Shopify Admin or check Stores in Wizdek. A pending managed installation can offer **Continue in Wizdek** to complete approval in a signed-in tab.

## Shopify approval for a customer store

1. Confirm the app can be installed on this shop. Configure its [IP allowlist](https://shopify.dev/docs/apps/build/security/credentials-and-data/restrict-api-access-to-your-ip-addresses) as required, including the outbound IP of the Wizdek API. Install the app using its Shopify custom install link if necessary.
2. Choose **Different organizations**. Copy the displayed **Allowed redirection URLs** value into the corresponding Shopify field. This is `<NEXT_PUBLIC_APP_URL>/api/shopify/oauth/callback`. Keep the public app URL consistent across the UI build and API runtime.
3. For a new registration, enter the requested scopes if you use the legacy scope configuration. With [Shopify-managed installation](https://shopify.dev/docs/apps/build/authentication-authorization/app-installation), configure scopes in Shopify. For an existing registration, check scopes under **Shopify apps**.
4. Choose **Continue to Shopify**. Use one browser signed into Wizdek with permission to manage the store and a Shopify account authorized to approve the app. The redirect leads to `/stores/oauth/callback`. Wizdek verifies the signed callback, exchanges the code server-side and returns to the original workspace. Each attempt has a single-use state valid for 10 minutes. Starting again invalidates the previous attempt.

A canceled installation can leave a new store pending. Retrying the same domain reuses its record. Changing to OAuth from another working method requires disconnecting first. A Shopify OAuth installation cannot be shared across workspaces. An app cannot be deleted while a store references it.

## Automatic renewal

Wizdek reuses a valid token until five minutes before expiry. For client credentials it requests another token as needed. Newly registered apps default to [expiring offline OAuth](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens). A successful refresh replaces the encrypted access and refresh tokens and both expiration dates in one transaction. Existing app settings and credentials stay unchanged.

Deploy the database migration with `pnpm db:migrate:deploy` before the API upgrade. Restart any in-progress OAuth approval initiated before the upgrade. With `JOBS_PROVIDER=pgboss` and a running worker, `shopify.token-maintenance` runs daily at 03:15 UTC. It renews connected OAuth stores whose current refresh token expires within seven days. The job retries transient failures up to twice. Expired or refused credentials require reconnection. The in-memory provider supports on-demand renewal only.

## Webhook signing secret

Flows can start from Shopify webhooks. Shopify signs every webhook with the client secret of the app that created the subscription, and the toolkit rejects deliveries whose signature does not match.

- A store connected through a registered app (OAuth install or app credentials) needs nothing more: the app's client secret is already stored.
- A store connected by a pasted access token has no app registered here. Open the store from the Stores page and, under **Webhook secret**, enter the client secret (API secret key) of the custom app the token belongs to. It is stored encrypted and is never displayed; a store manager can copy it from the panel (see [Editing a store](#editing-a-store)).

Until a secret is saved, a webhook flow cannot be activated on such a store.

## Store status

| Status | Meaning |
|--------|---------|
| Connected | The last check reached the store with working credentials |
| Pending install | An OAuth install was started and not finished |
| Reconnect required | Shopify rejected the credentials (for example the app was uninstalled or the token revoked) |
| Disconnected | Credentials were removed in the toolkit |

Select the store name or edit icon to open its settings. **Check health** refreshes the currency, granted scopes and Shopify name. To disconnect, turn off the **Integration** switch and confirm. This removes its access tokens, revokes store grants for functions and turns off flow activations. The store and its run history stay in the toolkit. Turn the switch on to reconnect using the store's domain, environment and connection method.

The trash icon and the **Delete store** button at the bottom of the edit panel open the same confirmation. Confirming permanently deletes the toolkit's store record, credentials, store-specific function grants, flow activations and flow run history. The confirmation shows the store name and domain. Flow definitions remain available for other stores. A flow numbers its next run from the highest remaining run number, so deleted trailing numbers can be reused. If a flow run is queued or running, wait for it to finish or cancel it before deleting the store.

A store marked Production carries a red PROD tag. The GraphQL console shows a red band for it and asks before sending a mutation, and the Run dialog uses a red button for it.

## Editing a store

People who can manage stores (Owner and Admin) can change a store from its settings panel. Edit one or more fields and choose **Save Changes** in the footer. The button becomes available when the form has valid changes. **Cancel** discards the draft.

- **Store name.** By default the name comes from Shopify and is refreshed on every health check. Once you rename a store, health checks and reconnects keep your name. **Use the Shopify name** goes back to the name Shopify reports.
- **Store domain and access token**, for stores connected by an access token. Edit either field or replace both together. Leave secret inputs empty to keep the stored values. The toolkit checks the new domain and token with Shopify before saving, and saves nothing if Shopify refuses them. The domain cannot be changed while a flow is activated on the store, because its webhook subscriptions live on the old shop, and it cannot be one another store in the organization already uses. Stores connected through an app get their tokens from the toolkit, so their domain and token are read-only; reconnect them instead.
- **API version.** Enter a supported version in the store settings and click **Save Changes**. The saved version becomes the default for requests to that store. The toolkit verifies support with Shopify when you save.
- **Copy** next to the access token and the webhook secret puts the value on the clipboard without showing it. The button shows **Copied** after the clipboard write succeeds. Each copy is recorded in the audit log as `shopify.store.secret_revealed`, with which secret was copied but never its value. For a store connected through an app, the copied token is the current one, renewed first if it was about to expire.

## Operating notes

- `SHOPIFY_TOKEN_ENCRYPTION_KEY` encrypts every stored token and client secret, and the URLs of [database connections](./database.md). Back it up with the database. If it is lost or changed, every store must be reconnected and every database connection added again.
- OAuth needs a URL Shopify can redirect to. Shopify may refuse an `http://localhost` redirect URL; if it does, run the app behind a tunnel or on its deployed host and register that URL instead. The access-token and app-credentials methods are unaffected.
- Connection events (app created, updated, deleted; store connected, OAuth started, disconnected, environment changed) are written to the organization's audit log. Tokens and secrets are never included.
