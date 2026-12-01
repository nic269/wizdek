---
title: Personal OMS connections and write settings in Wizdek
date: 2026-12-02
summary: Moved management configuration into the Wizdek control store and migrated the local connection.
---

# Personal OMS connections and write settings in Wizdek

## Change

A single Wizdek owner can manage connections and optional OMS data keys and object storage through Settings. The management bridge identity check runs during Test & save. Staging and production use the same per-connection Allow writes setting. Operations retain encrypted snapshots, version checks and production acknowledgements.

## Local cutover

Dry-ran the importer on a consistent SQLite copy before importing one existing profile and one set of resources. Compared the existing profile, revision, operation, snapshot and audit rows and the decrypted resource values before removing seven assignments from the local environment file. Verified the owner and encrypted settings in two fresh processes. The existing profile started with writes disabled. The cutover contacted no target OMS.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
