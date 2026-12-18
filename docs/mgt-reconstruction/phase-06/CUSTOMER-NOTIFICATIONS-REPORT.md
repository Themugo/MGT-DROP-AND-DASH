# Customer Notifications Report

## Implemented

- Existing in-app notification records and outbox are reused.
- Migration 0006 adds `read_at` and an unread customer index.
- Customer notification list includes read state and unread count.
- Customer-owned mark-as-read endpoint updates only the authenticated customer's in-app notification.
- Notification payload is allow-listed to customer-safe fields; arbitrary provider/internal metadata is not returned.
- Support ticket creation notifies active staff with the existing `customer.support` permission. Staff responses/status updates enqueue customer in-app notifications.

## Limitations

In-app delivery is distinct from external delivery. Email, SMS and WhatsApp remain unconfigured and are not claimed delivered.

## Verification

Phase 6 source verifier covers read-state persistence, ownership and safe payload behaviour. Unit test confirms allow-list filtering. Live outbox delivery remains blocked.
