# Phase 03 — published digital menu

PR #133 was merged into `main` at `5161534829187d86848a1ebbea4e16eab5ffcb30`.
The migration `20261207100000_restaurant_menu_publication.sql` is installed in
the `prontopos` Supabase project.

Existing product name, price and photo path are read server-side; no separate
product or stock records are created. Drafts and immutable published versions
are scoped to the branch, with owner/manager permissions, an active commercial
entitlement and optimistic revision control. Extras remain descriptive/priced
proposals until mapped to products in the ordering phase.

The responsive public route `/ementa/index.html?menu=<uuid>` reads only the current
publication. Published photo delivery is restricted to the current permitted
product path. Images are fetched with a publishable key and validated before
display. YouTube IDs are allowlisted; the embedded player is created after a
customer click, with autoplay disabled. Unpublished or inactive Premium menus
are unavailable. Phase 04 reuses this renderer on the permanent table QR route.

Git integration and the database migration do not establish that Lovable has
published the same version. Verify the live build manifest before announcing
availability to customers. See `restaurant-qr-phase-04.md` for the next phase.
