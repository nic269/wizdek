---
title: Named function actions
description: Discover callable actions and compose them in existing flows.
status: completed
priority: P1
created: 2026-12-01
---

# Named function actions

1. [Discover, select and execute actions](./phase-01-start.md)
2. [Compose actions in Flows](./phase-02-flows.md)

Preserve existing main-based manual, HTTP and scheduled runs. A saved flow is the unit of composition.

## Verification

Chromium covered legacy main, action selection, keyboard dispatch, publication, and saved Flow mappings. Docker exercised both runtime wrappers. The PostgreSQL integration test restarted the Flow executor between the completed Function call and its checkpoint and verified the runner received exactly one request per action.
