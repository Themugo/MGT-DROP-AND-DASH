# Invoice and Payment History Report

## Implemented

- Customer invoice list now includes server-calculated successful amount paid and outstanding balance.
- Customer invoice detail is owner-scoped and returns canonical invoice/order/booking/service information, payment records and refund records.
- Payment history and refund history reuse `payments` and `refunds` tables.
- Payment capability endpoint reports `mock_test` only when the existing non-production `MGT_ENABLE_MOCK_PAYMENTS=true` flag is enabled. Live provider capability is explicitly false.
- Customer portal only displays test-payment initiation in that explicit mock mode and labels it as no-real-funds test behaviour.

## Limitations

No live M-Pesa/card/bank adapter, provider refund execution or printable PDF invoice service was added. Invoice print uses browser print for the available invoice detail representation. Refund execution remains outside Phase 6.

## Verification

Source checks verify server-side balance calculation and live-payment prohibition. Live financial reconciliation, mock callback and refund state tests remain blocked.
