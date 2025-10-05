# TODO: Migrate Admin Panel to Firestore-only Backend

Goal: Replace any Supabase / other backend usage in the admin panel with Firebase Authentication + Firestore (no realtime DB, no other backends). Create small, well-tested service wrappers and incrementally switch components.

Short plan (high level)

- Audit: find all places that rely on Supabase/other backend or that check `hasSupabaseConnection`.
- Implement a thin Firestore service layer for each domain (users, attendance, schedules, cards, reports, settings).
- Migrate `AuthProvider` to use Firebase Auth + Firestore user profile storage (if not already wired).
- Replace UI usage with service calls (one component at a time). Keep API contracts stable and minimal.
- Add unit/integration tests and a smoke test (dev server + a minimal local dataset or emulator).
- Deploy/validate: run through typical admin flows and performance tests.

Why incremental?
- Keeps the app runnable while migrating.
- Enables small PRs and easier reviews.

Files/places to inspect now
- `src/lib/firebase.ts` (firebase config and exports) — already exists
- `src/components/AuthProvider.tsx` — central auth + data provider
- `src/components/*` (AdminAnalytics, AdminDashboard, CardManagement, ReportsManagement, ScheduleManagement, SettingsManagement, Teacher* components, etc.) — components that read/write backend
- `src/components/LoginForm.tsx` — initial login / registration flow
- `src/App.tsx` — top-level feature flags and UI indicators

Recommended implementation order (safe, logical)
1. Audit + create service stubs + tests
2. AuthProvider (Firebase Auth + profile lookup/sync in Firestore)
3. Login / Admin create (initial admin registration flow)
4. Users (admin list, teacher profiles)
5. Attendance records (tap in/out, reports)
6. Schedules and classrooms
7. Card management (RFID card mappings)
8. Reports and analytics (rebuild queries using Firestore where needed)
9. Settings and feature flags
10. Cleanup: remove Supabase code + docs update

Component -> Service mapping (suggested)
- AdminAnalytics.tsx -> services/analytics.ts (aggregate queries on attendance, teachers, classrooms)
- AdminDashboard.tsx -> services/dashboard.ts (high-level metrics)
- CardManagement.tsx -> services/cards.ts (CRUD for card assignments)
- ReportsManagement.tsx -> services/reports.ts (export, queries)
- ScheduleManagement.tsx -> services/schedules.ts
- SettingsManagement.tsx -> services/settings.ts
- TeacherProfile.tsx, TeacherOverview.tsx -> services/users.ts + services/attendance.ts
- LoginForm.tsx -> uses AuthProvider (AuthProvider calls into auth + users service)

Service contracts (minimal examples)

1) Auth service (auth.ts)
- init(): void
- createAdmin({ email, password, name }): Promise<{ userId: string } | Error>
- signIn(email, password): Promise<{ userId: string } | Error>
- signOut(): Promise<void>
- onAuthStateChanged(cb(user | null)): unsubscribe

2) Users service (users.ts)
- getUser(userId): Promise<User | null>
- getAdmins(): Promise<User[]>
- createAdminProfile(userId, profileData): Promise<void>
- updateUser(userId, patch): Promise<void>
- queryTeachers(filter): Promise<User[]>

User shape (Firestore document example)
{
  id: string, // keep document id equal to auth uid
  email: string,
  name: string,
  role: 'admin' | 'teacher' | 'staff',
  rfid_id?: string,
  is_active?: boolean,
  created_at: Timestamp,
  updated_at: Timestamp
}

3) Attendance service (attendance.ts)
- recordTap({ teacherId, classroomId, rfidId, type: 'in'|'out' }): Promise<AttendanceRecord>
- getAttendanceForTeacher(teacherId, dateRange): Promise<AttendanceRecord[]>
- queryAttendance(filter, options): Promise<Paged<AttendanceRecord>>

Attendance record shape
{
  id: string,
  teacher_id: string,
  classroom_id: string,
  rfid_id?: string,
  tap_in_time: Timestamp,
  tap_out_time?: Timestamp,
  created_at: Timestamp
}

Notes: Use snake_case keys in Firestore documents if you prefer; convert to camelCase in client helpers.

Edge cases and important considerations
- Auth + Firestore consistency: store user profile in Firestore under `users/{uid}` and keep it in sync on sign-up. Use server-side rules to restrict writes.
- One-admin restriction: if the app enforces a single admin, implement a transaction: check `admins` collection or query users with role=admin, and create only if none exist.
- Offline: Firestore has offline persistence on the web; decide if you want to enable it and how to reconcile.
- Batching: when writing multi-doc updates (e.g., create attendance + stats), use batched writes or transactions.
- Indexes: complex analytics queries may require composite indexes configured in Firestore console.
- Security rules: write strict rules (only admins can write certain collections, teachers can only read their data, etc.).
- Data migration: if you have existing data (Supabase), export + transform into Firestore shapes.

Development and testing
- Use the Firebase Emulator Suite locally for tests (Auth + Firestore). This avoids messing with production data.
- Install firebase SDK (already done): `npm i firebase`
- Add dev-only env or `.env.local` with Firebase config for dev, but prefer emulator config for tests.

Example: small Firestore helper (client-side)

```ts
// src/lib/firestoreServices/sampleUsers.ts
import { collection, doc, getDoc, getDocs, setDoc, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';

export async function getUserProfile(uid: string) {
  const ref = doc(db, 'users', uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() } as any;
}

export async function createUserProfile(uid: string, payload: any) {
  const ref = doc(db, 'users', uid);
  await setDoc(ref, { ...payload, created_at: new Date() });
}
```

AuthProvider migration checklist (detailed)
- [ ] Replace any Supabase auth logic with Firebase Auth calls in `AuthProvider`.
- [ ] On sign-up, create a Firestore `users/{uid}` document for profile data.
- [ ] Implement a `hasFirestoreConnection` boolean (if you need to show status) using a small read to `/.info` or using connectivity checks; but keep UI non-blocking.
- [ ] Provide methods used by UI: `login()`, `registerAdmin()`, `adminExists()`, `logout()`, `onAuthChange()`.
- [ ] Normalize name casing for fields (decide on snake_case or camelCase internally). Document mapping if both used.

Testing AuthProvider
- Unit: mock firebase/auth + firestore using dependency injection or the emulator.
- Integration: run against the Firebase emulator suite and exercise sign up / login / profile reads.

Security rules (starter)

Firestore rules skeleton (very high level):

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid} {
      allow read: if request.auth != null; // restrict further by role if needed
      allow write: if request.auth != null && request.auth.uid == uid; // only users write their own profile
    }

    match /attendance/{docId} {
      allow read: if request.auth != null;
      allow create: if request.auth != null && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin';
    }

    // additional rules per collection...
  }
}
```

Monitoring & analytics
- Consider logging admin actions to a `audit_logs` collection with admin uid and timestamp.
- Use Cloud Functions for heavy aggregations or pre-compute analytics if Firestore queries become expensive.

How to proceed (pick one)
- I can implement the `AuthProvider` migration to Firebase Auth + Firestore and wire `LoginForm.tsx` to it (recommended first step).
- Or I can add a `services/` folder and scaffold `users.ts`, `attendance.ts`, `schedules.ts` with typed function signatures and a few implementations.

If you want, I will:
1) scaffold `src/services` with typed service files + examples, and
2) implement `AuthProvider` to call into those services and demonstrate sign-up/login flows using the existing `src/lib/firebase.ts`.

Tell me which of the two (AuthProvider vs services scaffold) you want me to implement next, or say "do both" and I'll start with the scaffold then migrate `AuthProvider`.

