// ============================================
// VoiceMood AI — auth.js
// Handles login, signup, token storage
// ============================================


// ════════════════════════════════════════════
// TOKEN HELPERS
// Save, get, delete JWT from localStorage
// ════════════════════════════════════════════

function saveToken(token, user) {
  localStorage.setItem("vm_token", token);
  localStorage.setItem("vm_user",  JSON.stringify(user));
}

function getToken() {
  return localStorage.getItem("vm_token");
}

function getUser() {
  return JSON.parse(localStorage.getItem("vm_user") || "null");
}

function clearToken() {
  localStorage.removeItem("vm_token");
  localStorage.removeItem("vm_user");
}


// ════════════════════════════════════════════
// ROUTE PROTECTION
// Call this at top of analyze.html + result.html
// Redirects to login if not logged in
// ════════════════════════════════════════════

function requireAuth() {
  const token = getToken();
  if (!token) {
    window.location.href = "login.html";
  }
}


// ════════════════════════════════════════════
// REDIRECT IF ALREADY LOGGED IN
// Call this on login.html + signup.html
// So logged in users don't see login page again
// ════════════════════════════════════════════

function redirectIfLoggedIn() {
  const token = getToken();
  if (token) {
    window.location.href = "analyze.html";
  }
}


// ════════════════════════════════════════════
// HANDLE LOGIN
// Called when login button is clicked
// ════════════════════════════════════════════

async function handleLogin() {

  const email    = document.getElementById("emailInput").value.trim();
  const password = document.getElementById("passwordInput").value;
  const btn      = document.getElementById("loginBtn");

  // Hide previous messages
  hideMessages();

  // Basic validation
  if (!email || !password) {
    showAuthError("Please fill in all fields.");
    return;
  }

  // Show loading state on button
  btn.disabled    = true;
  btn.textContent = "Logging in...";

  try {
    const response = await fetch("/auth/login", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ email, password })
    });

    const data = await response.json();

    if (!response.ok) {
      // Show server error message
      showAuthError(data.error || "Login failed. Try again.");
      btn.disabled    = false;
      btn.textContent = "Login to VoiceMood AI";
      return;
    }

    // ── Success ──
    saveToken(data.token, data.user);
    showAuthSuccess(`Welcome back, ${data.user.name}! Redirecting...`);

    // Redirect to analyze page after short delay
    setTimeout(() => {
      window.location.href = "analyze.html";
    }, 1200);

  } catch (error) {
    showAuthError("Cannot connect to server. Make sure server is running.");
    btn.disabled    = false;
    btn.textContent = "Login to VoiceMood AI";
  }
}


// ════════════════════════════════════════════
// HANDLE SIGNUP
// Called when signup button is clicked
// ════════════════════════════════════════════

async function handleSignup() {

  const name     = document.getElementById("nameInput").value.trim();
  const email    = document.getElementById("emailInput").value.trim();
  const password = document.getElementById("passwordInput").value;
  const confirm  = document.getElementById("confirmInput").value;
  const btn      = document.getElementById("signupBtn");

  hideMessages();

  // Validation
  if (!name || !email || !password || !confirm) {
    showAuthError("Please fill in all fields.");
    return;
  }

  if (password.length < 6) {
    showAuthError("Password must be at least 6 characters.");
    return;
  }

  if (password !== confirm) {
    showAuthError("Passwords do not match.");
    return;
  }

  // Loading state
  btn.disabled    = true;
  btn.textContent = "Creating account...";

  try {
    const response = await fetch("/auth/signup", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ name, email, password })
    });

    const data = await response.json();

    if (!response.ok) {
      showAuthError(data.error || "Signup failed. Try again.");
      btn.disabled    = false;
      btn.textContent = "Create my account";
      return;
    }

    // ── Success ──
    saveToken(data.token, data.user);
    showAuthSuccess(`Account created! Welcome, ${data.user.name}! Redirecting...`);

    setTimeout(() => {
      window.location.href = "analyze.html";
    }, 1200);

  } catch (error) {
    showAuthError("Cannot connect to server. Make sure server is running.");
    btn.disabled    = false;
    btn.textContent = "Create my account";
  }
}


// ════════════════════════════════════════════
// LOGOUT
// Call this from any page to log out
// ════════════════════════════════════════════

function logout() {
  clearToken();
  window.location.href = "login.html";
}


// ════════════════════════════════════════════
// PASSWORD VISIBILITY TOGGLE
// ════════════════════════════════════════════

function togglePassword() {
  const input = document.getElementById("passwordInput");
  const btn   = document.getElementById("eyeBtn");

  if (input.type === "password") {
    input.type      = "text";
    btn.textContent = "🙈";
  } else {
    input.type      = "password";
    btn.textContent = "👁️";
  }
}


// ════════════════════════════════════════════
// PASSWORD STRENGTH CHECKER
// Only used on signup page
// ════════════════════════════════════════════

function checkPasswordStrength(password) {

  const wrap  = document.getElementById("strengthWrap");
  const fill  = document.getElementById("strengthFill");
  const label = document.getElementById("strengthLabel");

  if (!wrap) return;

  if (password.length === 0) {
    wrap.style.display = "none";
    return;
  }

  wrap.style.display = "flex";

  let score = 0;
  if (password.length >= 6)                          score++;
  if (password.length >= 10)                         score++;
  if (/[A-Z]/.test(password))                        score++;
  if (/[0-9]/.test(password))                        score++;
  if (/[^A-Za-z0-9]/.test(password))                score++;

  // Map score to color and label
  const levels = [
    { pct: "20%", color: "#ef4444", text: "Very weak" },
    { pct: "40%", color: "#f97316", text: "Weak"      },
    { pct: "60%", color: "#eab308", text: "Fair"      },
    { pct: "80%", color: "#84cc16", text: "Good"      },
    { pct: "100%",color: "#22c55e", text: "Strong"    },
  ];

  const level = levels[Math.min(score, 4)];

  fill.style.width      = level.pct;
  fill.style.background = level.color;
  label.textContent     = level.text;
  label.style.color     = level.color;
}


// ════════════════════════════════════════════
// UI HELPERS
// ════════════════════════════════════════════

function showAuthError(message) {
  const box  = document.getElementById("authError");
  const text = document.getElementById("authErrorText");
  if (box)  box.style.display  = "flex";
  if (text) text.textContent   = message;
}

function showAuthSuccess(message) {
  const box  = document.getElementById("authSuccess");
  const text = document.getElementById("authSuccessText");
  if (box)  box.style.display  = "flex";
  if (text) text.textContent   = message;
}

function hideMessages() {
  const err = document.getElementById("authError");
  const suc = document.getElementById("authSuccess");
  if (err) err.style.display = "none";
  if (suc) suc.style.display = "none";
}


// ════════════════════════════════════════════
// PAGE DETECTION — runs on every page load
// ════════════════════════════════════════════

window.addEventListener("DOMContentLoaded", () => {

  const page = window.location.pathname;

  // ── Login + Signup pages ──
  // Redirect away if already logged in
  if (page.includes("login.html") || page.includes("signup.html")) {
    redirectIfLoggedIn();
  }

  // ── Protected pages ──
  // Redirect to login if not logged in
  if (page.includes("analyze.html") || page.includes("result.html")) {
    requireAuth();
  }

  // ── Password strength — signup page only ──
  const passInput = document.getElementById("passwordInput");
  if (passInput && page.includes("signup.html")) {
    passInput.addEventListener("input", (e) => {
      checkPasswordStrength(e.target.value);
    });
  }

  // ── Allow pressing Enter to submit ──
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      if (page.includes("login.html")) handleLogin();
      if (page.includes("signup.html")) handleSignup();
    }
  });

});