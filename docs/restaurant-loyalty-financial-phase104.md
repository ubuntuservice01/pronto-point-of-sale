# Fase 10.4 — Preparação das recompensas financeiras

Este PR em rascunho contém o cadastro bloqueado de descontos em meticais, percentuais e produtos gratuitos, por filial, com pontos, consumo mínimo e validade a contar da criação. Só proprietário/gerente de restaurante Premium activo pode cadastrar. A restrição no banco impede activação até existir integração financeira segura. A lista de produtos apresenta até 500 activos da filial. Nenhum ponto, documento fiscal ou stock é modificado.

O SQL candidato está em `supabase/staged/restaurant_loyalty_financial_phase104.sql`; o CI gera uma migração com a CLI Supabase num ambiente descartável. Ainda não é migração de produção. Não aplicar nem publicar sem revisão e testes aprovados.

Bloqueios restantes: desconto por linha e base tributável, regras fiscais de produtos gratuitos, integração de cotação com reserva/consumo atómico de pontos, reversões e notas de crédito, contabilidade e reconciliação. A função restaurant_complete_tab_sale usa o motor de vendas existente; a cobrança actual envia desconto zero. O trigger loyalty_consume_on_paid captura erros para benefícios não monetários; para descontos financeiros essa tolerância não é suficiente. Não remover a restrição de activação antes de resolver estes pontos.

## Candidate settlement integration

The staged settlement code extends the quote fingerprint with one reserved general discount; only owner/manager may settle it, the canonical sale engine applies VAT and stock, and a private reconciliation checks the sale and consumes points before tab closure. The existing authorized FR accounting workflow checks revenue, tax, settlement and balanced journal against the sale. The UI confirms the authoritative discounted amount. The activation lock is deliberately retained; a disposable test transaction temporarily removes it solely to exercise synthetic settlement, then rolls back. No new fiscal release or real issuance occurs. Free-product line taxation, financial redemption reversal/refund policy, customer request UI, and actual end-to-end fiscal document/GL issuance tests remain outstanding. Do not remove the production activation lock.

The disposable integration test first asserts that the existing fiscal preapproval trigger refuses activation, then temporarily simulates a release in its rolled-back local fixture, creates a synthetic FR series and PGC accounts, exercises FR preview/issuance and automatic GL posting, verifies replay and forces deferred constraints. It must never run on a real project. Production remains blocked by both the fiscal preapproval trigger and the financial reward draft constraint. The accounting model currently recognizes net discounted revenue via the canonical FR rather than posting a separate gross-revenue/discount account entry; formal fiscal/accounting review is still required.

A first integration replay found that 38 already-installed fiscal, accounting and related SQL scripts were retained under docs/sql instead of supabase/migrations. The disposable CI checkout now restores their actual historical timestamps from the verified migration list. This does not move or reapply any scripts to production. The cashier's pre-quote payment checks are retained; management can enter a discounted amount below the gross local snapshot and the final server quote still validates the full amount.

## Return settlement candidate

Only a fully returned discounted sale, with reconciled original fiscal net/VAT/total and complete returned quantities, can reverse a consumed financial redemption once. Its original FIFO allocations are reopened, preserving expiry and grant reversals; expiry runs immediately. Partial returns do not restore spent points. Earned-point reversals remain the existing mechanism. The immutable consume entry is referenced by the compensating redemption_refund ledger row; no real money is paid by this process. The existing return fiscal wrapper retries on replay and audits loyalty reconciliation errors rather than preventing a legitimate refund. Fiscal NC remains the authorized original-document workflow; no automated issuance or duplicate payment. Isolated and full disposable tests cover these contracts; actual approval is pending.

The full schema replay was missing historical public product-import and pending-photo schema objects. Two exact reviewed SQL scripts from the recorded migration history are restored in the disposable CI checkout only. Do not apply these historical copies to production.

Free product activation remains locked: the current fiscal engine distributes a global discount proportionally, the return engine groups by product and disallows zero-value refunds, and a genuine free supply may have different VAT treatment than a commercial discount. A separately validated line-specific tax, stock and accounting model is required. Never represent a free product as a blanket discount or assume VAT zero.

The pending-photo script was found to be byte-for-byte identical to the existing 20261026143000 replay migration; its duplicate staged copy has been removed. The full integration test issues two synthetic NCs (one per return), then uses the existing customer_refund GL posting for each amount, preserving its no-duplicate and balanced-entry guards.

## Remaining release gates (8 December 2026)

The latest isolated PostgreSQL workflow passed on b1eaeb7. Full-schema replay failed before settlement tests at the historical audit chain LOCK TABLE statement; the same transaction requirement exists in the central VAT catalogue, PGC governance and fiscal-document control scripts. The disposable CI copies of all four scripts now have explicit BEGIN/COMMIT boundaries. Production scripts and controls remain unchanged. The quality workflow also failed in the mobile guest QR test (pending-state timeout), so the full suite must pass again; do not waive it.

### Free-product tax review before activation

The Mozambique VAT Code historically distinguishes commercial discounts (art. 15) from gratuitous supplies (art. 3(3)(e), art. 15(2)(b)), for which purchase price or cost may be relevant when input VAT was deducted; small-value offers may be subject to separate regulated limits. Law 10/2025 of 29 December revised art. 3 with effect from 1 January 2026. Decree 72/2026 of 11 November revises the VAT regulation and is reported to enter into force on 10 January 2027. These references are a starting point for fiscal review, not a determination that point redemption is exempt or a definitive interpretation of the current law. Verify the consolidated current text, the applicable small-value limits, and the precise treatment of loyalty points with AT or a qualified Mozambican tax adviser. Do not hardcode a threshold or a zero tax rate.

References: https://lobocarmona.com/storage/77/LOBO_VASQUES_MOZ_18_01_2022.pdf ; https://www.dlapiperafrica.com/pt/mozambique/insights/2026/Changes-to-the-Value-Added-Tax-Code- ; https://www.pwc.pt/pt/pwcinforfisco/flash/mocambique/mocambique-alteracao-republicacao-regulamento-codigo-iva.html

Required acceptance: distinguish conditional purchase discounts from a separate gratuitous supply; record product, quantity, original batch and documented cost, input VAT treatment and approved legal basis; reconcile immutable fiscal lines, correct GL accounts and physical stock; verify returns of zero-cash items, expired points, repeated requests, concurrent stock and point reservations, cancellation and branch isolation. Do not enable free_product or release fiscal issuance until verified. The production activation constraint remains in force.

## Offer fiscal review candidate

The new owner-only action offer_fiscal_review saves immutable, versioned proposals in a private RLS-enabled table. It verifies the reward is a disabled free product in the selected branch, snapshots one indivisible unit and its original FEFO batch with known positive documented cost and checks the current stock. The proposed classification, acquisition VAT treatment, legal reference, accounting note and explicitly supplied basis/rate (taxable proposal only) are recorded. The displayed VAT is a mathematical simulation, not a legal decision. For other classifications VAT remains undetermined, not zero. Only owner/manager can read the latest review; only owner can write. The review does not reserve stock, deduct points, emit invoices, approve an accounting account or authorize an actual gift. The original fiscal and activation gates remain in force. Fractional units and lots without documented costs are not supported by this preview. New isolated tests cover scope, permissions, history, expiry, cost, explicit VAT, stale writes and unchanged operational state.

Remaining historical transaction wrappers were identified from the recorded applied migration history and added to the CI copies of the fiscal procedure manual and compliance centre only. No production migration has been applied.

## Operational stock hold candidate

See docs/restaurant-loyalty-phase104-technical-audit.md. Private reservation and release are wired to existing redemption lifecycle, with product/lot mutation guards. There is no approval endpoint, guest offer redemption or delivery/GL adapter; the financial activation lock stays intact. The full CI fix for save_gl_config only renames its ambiguous variable. No production changes.
