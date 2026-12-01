---
title: Action feedback across the toolkit
date: 2026-12-02
summary: "Inline copy feedback, top-center promise toasts, and a compact store edit drawer."
---

# Action feedback across the toolkit

## Interface changes

Aligned the integration switch with OMS, including the thumb inset in both states. Restored permanent deletion at the end of the store edit drawer using the existing confirmation. Removed static field descriptions. The drawer now stages edits until Save Changes in the fixed footer. Cancel discards the draft. Permanent deletion uses a separate outlined danger section and confirmation.

## Shared feedback

The design system supplies a cascade copy button and a promise toast helper. Clipboard success is shown after a successful write. User-triggered network actions report progress and outcome in one toast. Passive notifications allow clicks to reach the mobile navigation beneath them.

## Verification

Checked desktop and mobile layouts and interaction paths against local fixtures. The app production build passed in a temporary checkout of the app package so the running development server could continue using its own files.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
