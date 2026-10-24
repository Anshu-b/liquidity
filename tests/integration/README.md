# `tests/integration`

These tests boot the memory gateway, the finance engine, and the fixture adapters. They do not call
Claude, CREAO, or Nessie.

`pnpm test:integration` runs this folder. Exit 0 means the suite passed. It is not a provider pass.
A skipped live call is not a success.

Tests must not print secrets and must not use a persona other than the fictional seeds.
