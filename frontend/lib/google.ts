/**
 * "Continue with Google" using a full-page redirect (OpenID Connect, response_type=id_token).
 * A redirect works inside an iPhone Home Screen app, where Google's pop-up flow often doesn't.
 *
 * Google sends the user back to /auth/google with the ID token in the URL fragment;
 * that page posts it to the API, which verifies it.
 */
const KEY = "ht_google";

interface Pending {
  state: string;
  nonce: string;
  inviteCode?: string;
}

const random = () => {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
};

export function startGoogleSignIn(clientId: string, inviteCode?: string) {
  const pending: Pending = { state: random(), nonce: random(), inviteCode: inviteCode || undefined };
  localStorage.setItem(KEY, JSON.stringify(pending));
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${location.origin}/auth/google`,
    response_type: "id_token",
    scope: "openid email profile",
    nonce: pending.nonce,
    state: pending.state,
    prompt: "select_account",
  });
  location.href = `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

/** Reads Google's reply from the URL fragment and checks it belongs to the sign-in we started. */
export function readGoogleResponse(): { idToken: string; nonce: string; inviteCode?: string } | { error: string } {
  const hash = new URLSearchParams(location.hash.slice(1));
  const raw = localStorage.getItem(KEY);
  localStorage.removeItem(KEY);
  if (hash.get("error")) {
    return { error: hash.get("error") === "access_denied" ? "Google sign-in was cancelled." : "Google sign-in failed." };
  }
  const pending: Pending | null = raw ? JSON.parse(raw) : null;
  const idToken = hash.get("id_token");
  if (!pending || !idToken || hash.get("state") !== pending.state) {
    return { error: "Google sign-in expired. Please try again." };
  }
  return { idToken, nonce: pending.nonce, inviteCode: pending.inviteCode };
}
