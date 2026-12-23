// Supabase credentials stay on the server. The browser receives only an opaque session cookie.
async function call(path, body, method = "POST", admin = true) {
  const key = admin
    ? process.env.SUPABASE_SERVICE_ROLE_KEY
    : process.env.SUPABASE_ANON_KEY;
  const response = await fetch(process.env.SUPABASE_URL + "/auth/v1/" + path, {
    method,
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const reason = await response.json().catch(() => ({}));
    throw Error(
      !admin
        ? "Check your email and password."
        : reason.code === "email_exists"
          ? "An account already uses this email. Please sign in or reset your password."
          : "Account service unavailable. Check the password and try again.",
    );
  }
  return response.json();
}
export async function createIdentity(user, password) {
  const result = await call("admin/users", {
    email: user.email,
    password,
    email_confirm: true,
    app_metadata: { boots_id: user.id, boots_role: user.role },
  });
  if (!result.id) throw Error("Account could not be created.");
  user.authId = result.id;
  delete user.salt;
  delete user.hash;
}
export async function verifyPassword(user, password) {
  const result = await call(
    "token?grant_type=password",
    { email: user.email, password },
    "POST",
    false,
  );
  if (
    !user.authId ||
    result.user?.id !== user.authId ||
    result.user.app_metadata?.boots_id !== user.id
  )
    throw Error("Account identity mismatch.");
  // App sessions are managed separately. Revoke the one-time password-grant session.
  await fetch(process.env.SUPABASE_URL + "/auth/v1/logout?scope=local", {
    method: "POST",
    headers: {
      apikey: process.env.SUPABASE_ANON_KEY,
      Authorization: "Bearer " + result.access_token,
    },
    signal: AbortSignal.timeout(3500),
  }).catch(() => {});
}
export async function resetIdentity(user, password) {
  if (!user.authId) throw Error("Account missing.");
  await call("admin/users/" + user.authId, { password }, "PUT");
}
