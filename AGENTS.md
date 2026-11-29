## RollCall Pro frontend boundaries

- Keep authentication and records behind future service integrations; the explicit interface preview must never imply a signed-in account or fabricate data, because no service is connected yet.
- Keep role navigation, shared workspace layout, and role-specific screen content in focused modules, because the product has three distinct roles and must remain easy to connect to real services later.
