# ADR-0001: Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-12-02
- **Commit:** —

## Context

The project grew to six npm packages, four example apps and several test layers in its first commit. Decisions such as "one model per tier" or "a sandbox folder per bridge connection" are spread across docs pages, code comments and commit messages, and are hard to find later.

## Decision

Keep Architecture Decision Records in `docs/adr/`, one Markdown file per decision, numbered in order and never renumbered. Each record has: Status, Date, Context, Decision, Consequences, and Evidence (the commits and files the decision can be traced to).

Records 0002–0016 were written after the fact from the project's commits so far (`e395592`, `9f6eb7b`, `d4d2f34`, `59342e7`, and PR #7's `fb5ff52` and `d3a8bb5`) and the code they introduced. New decisions get a new record in the same pull request that makes them.

## Consequences

- Reviewers can see why something is the way it is without reading the whole history.
- A superseded decision stays in place with its status changed to "Superseded by ADR-NNNN".

## Evidence

- This folder.
