# Notification Register

- Existing `notifications` table is extended with idempotency key, originating event metadata, last error and update timestamp.
- Booking received/confirmed, order lifecycle, invoice issued, payment status, assignment and fulfilment assignment enqueue in-app notifications transactionally with the originating action.
- The in-app worker marks queued in-app notifications delivered for display in the customer/staff inbox.
- Customer and staff inbox APIs are ownership-scoped.
- External channels are not delivered. The admin dispatch endpoint records an explicit failure when email/SMS/WhatsApp has no approved provider configured.
- No external credentials or provider integrations were assumed.
