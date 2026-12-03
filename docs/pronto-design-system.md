# Pronto Design System — v1
Phase 1.1: centralized visual foundation. Source of truth: `src/pronto-design-system.css`.

- Surface: white; workspace: light grey; border: subtle 1px; card radius: 14px.
- Space scale: 4, 8, 12, 16, 20, 24px. Ordinary desktop cards use 20px padding; narrow screens 16px. Standard card gaps 16px desktop, 12px narrow.
- Typography: Inter with system fallbacks, body 14px, label 13px, caption 12px, card titles 18px/16px. No external font download.
- Control defaults: 44px minimum, 40px compact token reserved for suitable future controls; preserve 44px touch target.
- Separate semantic success/warning/danger/info colours; no meaning encoded by colour alone.
- Merchant branding remains the source for primary/secondary and contrasting foreground colours via existing validated shop-brand variables.
- Existing ordinary shop-box, admin panels and financial KPI surfaces use shared tokens. New CSS hooks: pronto-card, pronto-card-title, pronto-button (primary/danger variants). Phase 1.2 will add reusable markup/form helpers and migrate module-specific components.
- Neutral workspace background replaces decorative wallpaper in merchant and Super Admin screens; login/PIN patterns and print styles remain unchanged.
- Fast checkout geometry, payment brand colours, authorization, fiscal calculations and database untouched.
- Load after legacy styles; service-worker precache supports offline assets. Prefer tokens for new styles. Do not introduce one-off colours, radii or spacing without documented exceptions.
