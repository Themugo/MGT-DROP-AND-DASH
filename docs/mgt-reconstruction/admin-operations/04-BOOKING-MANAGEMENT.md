# Booking Management

The existing `/api/admin/bookings` register now returns requested date window, customer, branch, service, quote status, price/currency, existing order reference and settled payment total. It remains branch-scoped.

The portal provides search and status filters and an available capacity slot selector. Confirmation uses the existing `/api/admin/bookings/:id/confirm` transaction, capacity row lock and canonical service-order creation. Confirmation now rejects a linked quote unless its canonical status is `approved`.

Staff-side cancellation and rescheduling controls were not added because the current staff API has no corresponding supported workflow. Existing customer cancellation/rescheduling APIs remain unchanged.
