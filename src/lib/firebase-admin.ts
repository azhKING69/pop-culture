import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

let adminApp: App | null = null;
let adminDb: Firestore | null = null;

function parseServiceAccount(): Record<string, string> | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  try {
    if (trimmed.startsWith("{")) {
      return JSON.parse(trimmed) as Record<string, string>;
    }
    const decoded = Buffer.from(trimmed, "base64").toString("utf8");
    return JSON.parse(decoded) as Record<string, string>;
  } catch {
    return null;
  }
}

export function isAdminFirestoreConfigured(): boolean {
  return Boolean(parseServiceAccount());
}

export function getAdminDb(): Firestore | null {
  if (adminDb) return adminDb;
  const serviceAccount = parseServiceAccount();
  if (!serviceAccount) return null;

  if (!adminApp) {
    adminApp =
      getApps().length > 0
        ? getApps()[0]
        : initializeApp({
            credential: cert(serviceAccount as Parameters<typeof cert>[0]),
          });
  }
  adminDb = getFirestore(adminApp);
  try {
    adminDb.settings({ ignoreUndefinedProperties: true });
  } catch {
    // settings may already be locked on hot-reload
  }
  return adminDb;
}
