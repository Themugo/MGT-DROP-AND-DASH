# Source Reuse and Exclusion Register

| Donor area/pattern | Decision | MGT treatment |
|---|---|---|
| React 18 + TypeScript + Vite foundation | ADAPT | Fresh MGT package/config; compatible baseline versions selected |
| Generic KES currency formatter | ADAPT | Independently implemented in `src/lib/format.ts` with finite-number validation |
| Generic slug normalization | ADAPT | Independently implemented in `src/lib/format.ts` |
| UI component library | DEFER | Individual components require dependency/style review before import |
| Supabase client/config/migrations | EXCLUDE | No cloud DB or donor Supabase identity imported |
| Flooring product/shop/cart pages | EXCLUDE | Not part of MGT laundry/cleaning foundation |
| Flooring construction/installation workflows | EXCLUDE | Not imported |
| Payment provider credentials and webhook configuration | EXCLUDE | Future MGT-specific integration design only |
| Donor customer/staff/payment records | EXCLUDE | No production data transferred |
| Donor deployment/domain configuration | EXCLUDE | MGT has no production deployment configured |
| Donor Git metadata | EXCLUDE | Fresh MGT repository initialized |

No complete donor source modules were copied. Only generic patterns were reimplemented/adapted after inspection. This reduces accidental coupling and branding/configuration inheritance.
