# Udaan Finance — Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Master Admin Authority**: Only verified `berlinkota7928@gmail.com` (`request.auth.token.email_verified == true`) or explicitly provisioned `/admins/{uid}` accounts can mutate CMS config, update partner assignments/sanctions, resolve GRO grievance tickets, or read across all users.
2. **PII Isolation**:
   - `/loan_applications/{appId}`, `/registered_clients/{clientId}`, `/client_notifications/{notifId}`, `/callback_requests/{cbId}`, and `/grievance_tickets/{ticketId}` contain borrower PII (`phone`, `email`, `panNumber`, `aadhaarLast4`). They are strictly restricted to `ownerUid == request.auth.uid` or `isAdmin()`.
   - Public document authenticity checks read ONLY `/verification_records/{docId}` via single-document `get` (no `allow list` for non-admins), exposing strictly masked name (`R***** S*****`) and non-PII sanction metrics.
3. **Temporal & Structural Integrity**:
   - All single-document operations validate `isValidId(docId)` (`^[a-zA-Z0-9_-]+$`, max 128 chars).
   - Every `string` check enforces `.size() <= MAX`.
   - `serverCreatedAt == request.time` on create (immutable thereafter) and `serverUpdatedAt == request.time` on create/update.
   - Terminal status `'disbursed'` locks state transitions for non-admins.
   - `ownerUid` cannot be spoofed on create (`incoming().ownerUid == request.auth.uid || isAdmin()`) and cannot be mutated on update (`incoming().ownerUid == existing().ownerUid`).

## 2. "Dirty Dozen" Security Audit Payloads (All Expected: PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: User with `email: "berlinkota7928@gmail.com"` and `email_verified: false` tries to write `/config/website_cms`. Rejected by `email_verified == true` check.
2. **Owner Hijack on Create**: Signed-in user `uid-A` attempts to create `/loan_applications/VR-999` with `ownerUid: "uid-B"`. Rejected by `incoming().ownerUid == request.auth.uid`.
3. **Ghost Field / Shadow Update**: Borrower updates `/loan_applications/VR-101` adding `"sanctionDetails": {...}` or `"isAdminOverride": true`. Rejected by `affectedKeys().hasOnly(...)`.
4. **Terminal State Bypass**: Borrower attempts to mutate `status` or `documents` on an already `disbursed` loan file. Rejected by `existing().status != 'disbursed'`.
5. **Cross-Tenant PII Read**: Authenticated user `uid-A` attempts `getDoc` on `/registered_clients/CL-B` belonging to `uid-B`. Rejected by `existing().ownerUid == request.auth.uid || isAdmin()`.
6. **Scrape-All List Query**: Unauthenticated or non-admin user runs `getDocs(collection(db, 'verification_records'))` or queries `loan_applications` without `ownerUid == auth.uid`. Rejected by `allow list` rules.
7. **Self-Assigned Admin Escalation**: Authenticated user `uid-A` tries to write `/admins/uid-A`. Rejected by `isAdmin()`.
8. **ID Poisoning**: Attacker attempts `setDoc(doc(db, 'loan_applications', 'a'.repeat(200) + '$$$'), ...)`. Rejected by `isValidId(appId)`.
9. **Denial-of-Wallet Oversized String**: Attacker submits a 500KB string in `grievance_tickets.description`. Rejected by `data.description.size() <= 1500`.
10. **Grievance Admin Reply Tampering**: Borrower updates own `/grievance_tickets/GRV-1` attempting to set `status: "Resolved"` or inject `adminReply`. Rejected by `affectedKeys().hasOnly(['description', 'updatedAt', 'serverUpdatedAt'])`.
11. **Backdated Timestamp Spoof**: Client sets `serverCreatedAt` to year 2020 instead of `serverTimestamp()`. Rejected by `incoming().serverCreatedAt == request.time`.
12. **Public CMS Defacement**: Regular authenticated borrower tries to update `/config/app_admin` to change ROI or broadcast banner. Rejected by `isAdmin()`.
13. **Self-Sanctioned Loan / Bank PDF Spoof**: Non-admin user tries to create a loan in `approved` status with `sanctionDetails`, or set `bankStatementStatus: "Verified"` / `selfieStatus: "Verified"` / `gpsStatus: "Verified"` or update a `Suspended` profile. Rejected by `loan_applications` and `registered_clients` rules.
14. **Verified Record Tampering**: Non-admin owner tries to edit PAN/income/city when `kycStatus == 'Verified'`, overwrite GPS when `gpsStatus == 'Verified'`, replace selfie when `selfieStatus == 'Verified'`, or replace bank PDF when `bankStatementStatus == 'Verified'`. Rejected until Admin unlocks the respective status.
15. **Loan Document Array / Subcollection Bypass**: Non-admin owner uses DevTools/REST API to modify `loan_applications.documents` directly, create a document with `status: 'Verified'`, or overwrite a `/loan_applications/{appId}/documents/{docId}` record whose `status == 'Verified'`. Rejected by `loan_applications` and `documents` subcollection rules.
16. **Fee / Limit / Security Log Spoof**: Non-admin owner tries to set `disbursalChecklist.docFeeStatus = 'Verified Paid'`, `docFeeEnabledByAdmin = true`, `transferEnabledByAdmin = true`, `preApprovedLimit > 5000000`, or `login_security_logs.reviewStatus = 'Verified Safe'`. Rejected by Firestore rules.
17. **SMS Consent & Admin-Lock Bypass**: Non-admin owner tries to sync `syncedSmsRecords` without `smsPermissionStatus == 'Approved'`, self-set `smsAdminVerified = true` / `smsSyncRequestedAt` / `smsAdminNote`, or overwrite SMS consent/metadata after Admin marks `smsAdminVerified = true` or `smsPermissionStatus = 'Revoked by Admin'`. Rejected by Firestore rules.
18. **Repayment Ledger Tampering**: Non-admin user tries to create a `/loan_applications/{appId}/repayments/{repayId}` receipt for another owner's loan, use invalid gateway/amount/ID, or mutate/delete an existing repayment receipt after capture. Rejected by `isValidLoanRepayment` and immutable `allow update, delete: if isAdmin()` rules while keeping the parent `/loan_applications/{appId}` `disbursed` status lock intact.


