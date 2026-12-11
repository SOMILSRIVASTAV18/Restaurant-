# Security Specification & Payload TDD

## 1. Data Invariants
1. **Menu, Offers & Settings Integrity**: Only verified restaurant owners (`isOwner()`) may create, modify, or delete `settings`, `menuItems`, `offers`, `staff`, or `admins`.
2. **Order Ownership & Identity**: An order in `/orders/{orderId}` cannot be created unless `request.auth != null && request.auth.token.email_verified == true`, `incoming().customerId == request.auth.uid`, `incoming().status == 'placed'`, and server timestamps match `request.time`.
3. **Order Item Bound**: Every order must contain between 1 and 30 line items (`items.size() >= 1 && items.size() <= 30`) and `totalAmount >= 0`.
4. **Tiered Order Updates**:
   - Customers may only update payment fields (`paymentMethod`, `paymentStatus`, `paymentRef`, `updatedAt`) on their own unpaid/non-cancelled orders, or cancel an order that is still in `placed` status.
   - Active Staff (`isStaff()`) may update kitchen/service status (`status`), payment verification (`paymentStatus`, `paymentRef`), and `updatedAt` without altering customer identity or bill totals.
   - Owners (`isOwner()`) have full administrative override while preserving `customerId` and `createdAt` immutability.
5. **PII Isolation**: Staff phone/email records in `/staff/{staffId}` and customer orders in `/orders/{orderId}` are never publicly readable; customers can only read/list orders where `resource.data.customerId == request.auth.uid`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Order Create**: Anonymous/signed-out client attempts `setDoc(/orders/ord_1, validOrder)` -> Denied.
2. **Identity Spoofing on Order Create**: Customer A (`uid_a`) creates `/orders/ord_2` with `customerId: "uid_b"` -> Denied.
3. **Status Shortcutting on Create**: Customer creates `/orders/ord_3` with `status: "completed"` and `paymentStatus: "paid"` -> Denied.
4. **Shadow Field Injection on Order**: Customer creates `/orders/ord_4` with extra ghost field `isFreeOverride: true` -> Denied by `keys().hasOnly(...)`.
5. **Client Timestamp Forgery**: Customer creates `/orders/ord_5` with backdated `createdAt` (`!= request.time`) -> Denied.
6. **Customer Bill Tampering on Update**: Customer updates their existing order to change `totalAmount: 1` -> Denied by `affectedKeys().hasOnly(...)`.
7. **Customer Reading Other Customer's Order**: Customer A runs `getDoc(/orders/ord_of_customer_b)` or `list` without `customerId == uid_a` -> Denied.
8. **Unverified Email Spoof**: Signed-in user with `email: "somilsrivastav18@gmail.com"` and `email_verified: false` attempts owner write on `/menuItems/item_1` -> Denied.
9. **Non-Owner Menu Manipulation**: Customer attempts to update `/menuItems/item_1` `price: 0` -> Denied.
10. **Non-Owner Staff Self-Promotion**: Customer attempts to create `/staff/customer_gmail_com` with `active: true` -> Denied.
11. **Path ID Poisoning**: Attacker attempts to write `/orders/invalid..id$$` with 2KB junk ID -> Denied by `isValidId()`.
12. **Terminal State Modification by Customer**: Customer attempts to modify paymentMethod on an order already marked `status: "cancelled"` or `paymentStatus: "paid"` -> Denied.
