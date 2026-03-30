// ============================================
// VoiceMood AI — server.js
// Express + MongoDB + JWT Authentication
// ============================================

const express    = require("express");
const cors       = require("cors");
const mongoose   = require("mongoose");
const jwt        = require("jsonwebtoken");
const bcrypt     = require("bcryptjs");
require("dotenv").config();

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static("public"));


// ════════════════════════════════════════════
// MONGODB CONNECTION
// ════════════════════════════════════════════
mongoose.connect(process.env.MONGODB_URI)
  .then(() => console.log("✅ MongoDB connected"))
  .catch(err => console.error("❌ MongoDB error:", err));


// ════════════════════════════════════════════
// USER MODEL
// Defines what a user looks like in database
// ════════════════════════════════════════════
const userSchema = new mongoose.Schema({

  name: {
    type:     String,
    required: true,
    trim:     true
  },

  email: {
    type:      String,
    required:  true,
    unique:    true,
    lowercase: true,
    trim:      true
  },

  password: {
    type:     String,
    required: true,
    minlength: 6
  },

  createdAt: {
    type:    Date,
    default: Date.now
  }

});

const User = mongoose.model("User", userSchema);


// ════════════════════════════════════════════
// JWT HELPER — Generate token
// ════════════════════════════════════════════
function generateToken(userId) {
  return jwt.sign(
    { id: userId },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );
}


// ════════════════════════════════════════════
// JWT MIDDLEWARE — Protect routes
// Checks token before allowing API access
// ════════════════════════════════════════════
function protect(req, res, next) {

  // Get token from request header
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Access denied. Please login first."
    });
  }

  const token = authHeader.split(" ")[1];

  try {
    // Verify token is valid and not expired
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; // attach user info to request
    next();             // allow to proceed

  } catch (error) {
    return res.status(401).json({
      error: "Session expired. Please login again."
    });
  }
}


// ════════════════════════════════════════════
// GEMINI HELPER
// ════════════════════════════════════════════
async function callGemini(prompt) {

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${process.env.GEMINI_API_KEY}`,
    {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }]
      })
    }
  );

  const data = await res.json();

  if (!res.ok) {
    console.error("Gemini error:", JSON.stringify(data));
    throw new Error(`Gemini API error: ${res.status}`);
  }

  const raw = data.candidates[0].content.parts[0].text;
  return raw.replace(/```json|```/g, "").trim();
}


// ════════════════════════════════════════════
// ROUTE: POST /auth/signup
// Creates a new user account
// ════════════════════════════════════════════
app.post("/auth/signup", async (req, res) => {
  try {
    const { name, email, password } = req.body;

    // ── Validate inputs ──
    if (!name || !email || !password) {
      return res.status(400).json({
        error: "Please fill all fields."
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        error: "Password must be at least 6 characters."
      });
    }

    // ── Check if email already exists ──
    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(400).json({
        error: "Email already registered. Please login."
      });
    }

    // ── Hash password (never store plain text) ──
    const hashedPassword = await bcrypt.hash(password, 12);

    // ── Create user in MongoDB ──
    const user = await User.create({
      name,
      email,
      password: hashedPassword
    });

    // ── Generate JWT token ──
    const token = generateToken(user._id);

    res.status(201).json({
      message: "Account created successfully!",
      token,
      user: {
        id:    user._id,
        name:  user.name,
        email: user.email
      }
    });

  } catch (error) {
    console.error("Signup error:", error.message);
    res.status(500).json({ error: "Server error. Try again." });
  }
});


// ════════════════════════════════════════════
// ROUTE: POST /auth/login
// Logs in existing user
// ════════════════════════════════════════════
app.post("/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    // ── Validate inputs ──
    if (!email || !password) {
      return res.status(400).json({
        error: "Please enter email and password."
      });
    }

    // ── Find user in MongoDB ──
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({
        error: "No account found. Please sign up first."
      });
    }

    // ── Compare password with hashed version ──
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({
        error: "Wrong password. Please try again."
      });
    }

    // ── Generate JWT token ──
    const token = generateToken(user._id);

    res.json({
      message: "Login successful!",
      token,
      user: {
        id:    user._id,
        name:  user.name,
        email: user.email
      }
    });

  } catch (error) {
    console.error("Login error:", error.message);
    res.status(500).json({ error: "Server error. Try again." });
  }
});


// ════════════════════════════════════════════
// ROUTE: GET /auth/me
// Returns current logged in user info
// Protected — needs valid JWT token
// ════════════════════════════════════════════
app.get("/auth/me", protect, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("-password");
    res.json({ user });
  } catch (error) {
    res.status(500).json({ error: "Server error." });
  }
});


// ════════════════════════════════════════════
// ROUTE: POST /analyze
// Protected — only logged in users can analyze
// ════════════════════════════════════════════
app.post("/analyze", protect, async (req, res) => {
  try {
    const { text } = req.body;

    if (!text || text.trim().length < 3) {
      return res.status(400).json({
        error: "No transcript provided."
      });
    }

    // ── Emotion Analysis ──
    const analysisPrompt = `
You are a mental health voice analysis AI.
Analyze this spoken text and return ONLY a valid JSON object.
No explanation. No markdown. No backticks. Just raw JSON.

Text: "${text}"

Return exactly this format:
{
  "topEmotion": "one of: Stressed, Anxious, Sad, Calm, Happy",
  "confidence": number between 60 and 95,
  "allEmotions": [
    { "name": "Stressed", "score": 0.00 },
    { "name": "Anxious",  "score": 0.00 },
    { "name": "Sad",      "score": 0.00 },
    { "name": "Calm",     "score": 0.00 },
    { "name": "Happy",    "score": 0.00 }
  ],
  "voiceTone":   "one of: Tense, Steady, Upbeat, Flat, Neutral",
  "speechPace":  "one of: Fast, Normal, Slow",
  "energyLevel": "one of: High, Moderate, Low",
  "sentiment":   "one of: Positive, Negative, Neutral, Mixed"
}

Rules:
- allEmotions scores must add up to exactly 1.0
- topEmotion must match the emotion with highest score
- confidence is a whole number like 78 not 0.78
`;

    const analysisText = await callGemini(analysisPrompt);
    const analysis     = JSON.parse(analysisText);

    // ── Suggestions ──
    const suggestionPrompt = `
You are a compassionate mental health wellness assistant.
A person is feeling: ${analysis.topEmotion}
What they said: "${text}"

Give exactly 3 short practical coping suggestions.
Return ONLY a valid JSON array. No markdown. No backticks. Raw JSON only.

[
  {
    "icon": "one relevant emoji",
    "title": "max 4 words",
    "description": "exactly 2 sentences of practical advice"
  },
  { "icon": "...", "title": "...", "description": "..." },
  { "icon": "...", "title": "...", "description": "..." }
]
`;

    const suggestionText = await callGemini(suggestionPrompt);
    const suggestions    = JSON.parse(suggestionText);

    res.json({ analysis, suggestions });

  } catch (error) {
    console.error("Analyze error:", error.message);
    res.status(500).json({ error: "Server error. Please try again." });
  }
});


// ════════════════════════════════════════════
// START SERVER
// ════════════════════════════════════════════
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});




