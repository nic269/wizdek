---
title: Simplify the dashboard and store management
date: 2026-12-02
summary: "Welcome artwork, OMS typography, editable API defaults and separate disconnect and permanent delete controls."
---

# Simplify the dashboard and store management

## Dashboard and typography

Replaced dashboard queries and the setup checklist with a greeting and the supplied Shopify illustration. Matched the OMS interface sizes of 12, 14 and 20px. Code editors retain their own typography.

## Store management

The integration switch starts disconnect or reconnect. The trash action permanently removes the toolkit store record after confirmation. The settings drawer shares a masked credential field for static access tokens and webhook secrets, and managers can select the store's supported default Admin API version.

Two additive migrations track in-flight activation changes and index runs by store and status. Store deletion returns a conflict while runs or activation changes are active so it can remove webhooks and schedules before credentials are deleted.

## Verification

Ran local browser tests with disposable PostgreSQL data and fake Shopify. Confirmed both integration switch directions, deletion, copying secrets and persistence of API version changes. Checked the table and edit drawer on desktop and mobile.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
