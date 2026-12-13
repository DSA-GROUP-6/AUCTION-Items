const AUTH_USERS_KEY = "auction_users";
const AUTH_SESSION_KEY = "auction_session";

// ---------- Storage helpers ----------
function loadUsers() {
  try {
    return JSON.parse(localStorage.getItem(AUTH_USERS_KEY)) || {};
  } catch {
    return {};
  }
}

function saveUsers(users) {
  localStorage.setItem(AUTH_USERS_KEY, JSON.stringify(users));
}

// ---------- Password hashing ----------
function bytesToHex(bytes) {
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

async function hashPassword(password, saltHex) {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: hexToBytes(saltHex), iterations: 120000, hash: "SHA-256" },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

// ---------- Sign up ----------
async function registerUser({ name, email, password }) {
  const users = loadUsers();
  const key = email.trim().toLowerCase();

  if (users[key]) {
    return { ok: false, error: "An account with this email already exists." };
  }

  const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await hashPassword(password, salt);

  users[key] = { name: name.trim(), salt, hash, createdAt: new Date().toISOString() };
  saveUsers(users);

  return { ok: true };
}

// ---------- Sign in ----------
async function loginUser({ email, password, remember }) {
  const users = loadUsers();
  const key = email.trim().toLowerCase();
  const user = users[key];

  // Same message for "no account" and "wrong password" on purpose
  const fail = { ok: false, error: "Incorrect email or password." };
  if (!user) return fail;

  const hash = await hashPassword(password, user.salt);
  if (hash !== user.hash) return fail;

  const session = JSON.stringify({ email: key, name: user.name });
  // "Remember me" keeps the session after the browser closes
  (remember ? localStorage : sessionStorage).setItem(AUTH_SESSION_KEY, session);
  (remember ? sessionStorage : localStorage).removeItem(AUTH_SESSION_KEY);

  return { ok: true, user: { email: key, name: user.name } };
}

// ---------- Session helpers (use these on other pages) ----------
function getCurrentUser() {
  try {
    return JSON.parse(
      sessionStorage.getItem(AUTH_SESSION_KEY) || localStorage.getItem(AUTH_SESSION_KEY)
    );
  } catch {
    return null;
  }
}

function logout() {
  sessionStorage.removeItem(AUTH_SESSION_KEY);
  localStorage.removeItem(AUTH_SESSION_KEY);
}

// ---------- Entry point used by the login page ----------
async function sendToServer(kind, data) {
  if (!window.crypto || !crypto.subtle) {
    return {
      ok: false,
      error: "This browser can't secure passwords here. Open the page over https or localhost."
    };
  }
  try {
    if (kind === "register") return await registerUser(data);
    if (kind === "login") return await loginUser(data);
    return { ok: false, error: "Unknown request." };
  } catch (err) {
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
