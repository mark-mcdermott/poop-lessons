import { eq } from 'drizzle-orm';
import { getAuth } from './auth';
import { getDb } from './db';
import { user } from './db/schema';
import { refuse } from './site';

/** An account as the server knows it. */
export interface SignedInUser {
  /** The row id, for joins. It stays on the server. */
  id: number;
  /** The account's public name, for anything that leaves the server. */
  uuid: string;
  name: string;
  /** For a guest, a made-up address that reaches nobody. */
  email: string;
  /** True for somebody learning with no account yet. */
  guest: boolean;
}

/**
 * Who is asking, or null. There is no middleware: each handler asks for
 * itself, so each is safe when reached directly.
 */
export async function resolveUser(request: Request): Promise<SignedInUser | null> {
  const session = await (await getAuth()).api.getSession({ headers: request.headers });
  if (!session) return null;
  const db = await getDb();
  const [found] = await db
    .select({ id: user.id, uuid: user.uuid, name: user.name, email: user.email, guest: user.isAnonymous })
    .from(user)
    .where(eq(user.email, session.user.email))
    .limit(1);
  return found ?? null;
}

/** The account asking, or the answer to give when nobody is logged in. */
export async function signedIn(request: Request): Promise<{ user: SignedInUser } | { refusal: Response }> {
  const found = await resolveUser(request);
  return found ? { user: found } : { refusal: refuse('signed_out', 'Log in first.', 401) };
}
