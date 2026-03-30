// ============================================
// VoiceMood AI — script.js (FINAL CLEAN)
// Secure + Full UI + Result Page Logic
// ============================================


// ════════════════════════════════════════════
// GLOBAL VARIABLES
// ════════════════════════════════════════════
let isRecording     = false;
let recognition     = null;
let transcript      = "";
let timerInterval   = null;
let timerSeconds    = 0;
let analyzeBtnShown = false;


// ════════════════════════════════════════════
// TOGGLE RECORDING
// ════════════════════════════════════════════
function toggleRecording() {
  if (!isRecording) startRecording();
  else stopAndAnalyze();
}


// ════════════════════════════════════════════
// START RECORDING
// ════════════════════════════════════════════
function startRecording() {

  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    showError("Use Google Chrome for voice recording.");
    return;
  }

  transcript = "";

  recognition                = new SpeechRecognition();
  recognition.lang           = "en-IN";
  recognition.continuous     = true;
  recognition.interimResults = true;

  // When mic starts successfully
  recognition.onstart = () => {
    isRecording = true;
    updateUIRecording(true);
    startTimer();

    // Show analyze button after 5 seconds
    setTimeout(() => {
      const btn = document.getElementById("analyzeBtn");
      if (btn && !analyzeBtnShown) {
        btn.style.display = "inline-flex";
        analyzeBtnShown   = true;
      }
    }, 5000);
  };

  // Live speech to text
  recognition.onresult = (event) => {
    let interim = "";
    let final   = "";

    for (let i = event.resultIndex; i < event.results.length; i++) {
      if (event.results[i].isFinal)
        final += event.results[i][0].transcript + " ";
      else
        interim += event.results[i][0].transcript;
    }

    transcript += final;
    showTranscript(transcript + (interim ? interim + "..." : ""));
  };

  // Restart if mic stops unexpectedly
  recognition.onend = () => {
    if (isRecording) recognition.start();
  };

  recognition.onerror = (event) => {
    if (event.error === "not-allowed") {
      showError("Microphone access denied. Please allow mic and try again.");
    }
  };

  recognition.start();
}


// ════════════════════════════════════════════
// TIMER
// ════════════════════════════════════════════
function startTimer() {
  timerSeconds = 0;

  const timerEl = document.getElementById("timer");
  const display = document.getElementById("timerDisplay");

  if (timerEl) timerEl.style.display = "block";

  timerInterval = setInterval(() => {
    timerSeconds++;

    const mins = Math.floor(timerSeconds / 60);
    const secs = timerSeconds % 60;

    if (display) {
      display.textContent =
        `${mins}:${secs.toString().padStart(2, "0")}`;
    }

    if (timerSeconds >= 60) stopAndAnalyze();
  }, 1000);
}

function stopTimer() {
  clearInterval(timerInterval);
}


// ════════════════════════════════════════════
// STOP AND ANALYZE
// Sends transcript to backend with JWT token
// ════════════════════════════════════════════
async function stopAndAnalyze() {

  if (!isRecording) return;

  isRecording = false;
  stopTimer();

  if (recognition) {
    recognition.onend = null;
    recognition.stop();
  }

  updateUIRecording(false);

  // ── Read corrected transcript if user edited it ──
  const editedText = document.getElementById("transcriptText");
  if (editedText) transcript = editedText.textContent.trim();

  if (!transcript || transcript.trim().length < 3) {
    showError("We could not hear anything. Please speak clearly and try again.");
    return;
  }

  showLoading();

  try {

    await tickLoadStep("step1");

    // ── GET JWT TOKEN from localStorage ──
    // This is the only change from before
    // Without this token server will reject the request
    const token = localStorage.getItem("vm_token");

    // If no token found — user is not logged in
    if (!token) {
      window.location.href = "login.html";
      return;
    }

    // ── SEND REQUEST WITH TOKEN IN HEADER ──
    const response = await fetch("/analyze", {
      method: "POST",
      headers: {
        "Content-Type":  "application/json",
        "Authorization": `Bearer ${token}`  // JWT token goes here
      },
      body: JSON.stringify({ text: transcript })
    });

    await tickLoadStep("step2");

    // If server returns 401 — token expired or invalid
    if (response.status === 401) {
      localStorage.removeItem("vm_token");
      localStorage.removeItem("vm_user");
      window.location.href = "login.html";
      return;
    }

    if (!response.ok) {
      const errData = await response.json();
      throw new Error(errData.error || "Server error");
    }

    const result = await response.json();

    await tickLoadStep("step3");

    // ── Clean and prepare analysis data ──
    const analysisResult = result.analysis     || {};
    const suggestions    = result.suggestions  || [];

    // Confidence comes as whole number from server e.g. 78
    analysisResult.confidence = Math.round(
      analysisResult.confidence || 0
    );

    // Add emoji to each emotion
    analysisResult.allEmotions = (analysisResult.allEmotions || []).map(e => ({
      name:  e.name  || "Unknown",
      score: e.score || 0,
      emoji: getEmoji(e.name)
    }));

    // ── Save to sessionStorage ──
    sessionStorage.setItem("analysisResult", JSON.stringify(analysisResult));
    sessionStorage.setItem("suggestions",    JSON.stringify(suggestions));
    sessionStorage.setItem("transcript",     transcript);

    // ── Go to result page ──
    setTimeout(() => {
      window.location.href = "result.html";
    }, 600);

  } catch (error) {
    console.error("Analysis error:", error.message);
    showError("Server error. Make sure your server is running and try again.");
  }
}


// ════════════════════════════════════════════
// RESULT PAGE — Load and render all data
// ════════════════════════════════════════════
function loadResultPage() {

  const analysisResult  =
    JSON.parse(sessionStorage.getItem("analysisResult") || "null");
  const suggestions     =
    JSON.parse(sessionStorage.getItem("suggestions")    || "null");
  const savedTranscript =
    sessionStorage.getItem("transcript") || "";

  // If user opened result.html directly without analyzing
  if (!analysisResult) {
    document.querySelector(".result-main").innerHTML = `
      <div style="padding:4rem 1rem; text-align:center;">
        <p style="font-size:1.1rem; color:#4a7a61; margin-bottom:1.5rem;">
          No result found. Please analyze your voice first.
        </p>
        <a href="analyze.html"
           style="background:#1B4332; color:white;
                  padding:0.8rem 2rem; border-radius:100px;
                  text-decoration:none; font-size:1rem;">
          Go to Analyze
        </a>
      </div>
    `;
    return;
  }

  // ── Primary emotion card ──
  const emojiEl = document.getElementById("emotionEmoji");
  const nameEl  = document.getElementById("emotionName");
  if (emojiEl) emojiEl.textContent = getEmoji(analysisResult.topEmotion);
  if (nameEl)  nameEl.textContent  = analysisResult.topEmotion;

  // ── Confidence bar — animate after short delay ──
  setTimeout(() => {
    const bar = document.getElementById("confidenceBar");
    const pct = document.getElementById("confidencePct");
    if (bar) bar.style.width = `${analysisResult.confidence}%`;
    if (pct) pct.textContent = `${analysisResult.confidence}%`;
  }, 400);

  // ── Emotion breakdown bars ──
  const grid = document.getElementById("breakdownGrid");
  if (grid && analysisResult.allEmotions) {

    grid.innerHTML = analysisResult.allEmotions
      .sort((a, b) => b.score - a.score)
      .map(e => `
        <div class="breakdown-row">
          <span class="br-emoji">${e.emoji}</span>
          <span class="br-name">${e.name}</span>
          <div class="br-bar-wrap">
            <div class="br-bar" id="bar-${e.name}"
                 style="width:0%;
                 background:linear-gradient(90deg,#1B4332,#52B788);">
            </div>
          </div>
          <span class="br-pct">
            ${Math.round((e.score || 0) * 100)}%
          </span>
        </div>
      `).join("");

    // Animate bars after render
    setTimeout(() => {
      analysisResult.allEmotions.forEach(e => {
        const bar = document.getElementById(`bar-${e.name}`);
        if (bar) bar.style.width = `${Math.round((e.score || 0) * 100)}%`;
      });
    }, 500);
  }

  // ── Voice detail cards ──
  const set = (id, val) => {
    const el = document.getElementById(id);
    if (el && val) el.textContent = val;
  };

  set("toneValue",      analysisResult.voiceTone);
  set("paceValue",      analysisResult.speechPace);
  set("energyValue",    analysisResult.energyLevel);
  set("sentimentValue", analysisResult.sentiment);

  // ── Suggestions ──
  const sugGrid = document.getElementById("suggestionsGrid");
  if (sugGrid && suggestions && suggestions.length > 0) {
    sugGrid.innerHTML = suggestions.map(s => `
      <div class="suggestion-card">
        <span class="sug-icon">${s.icon}</span>
        <h3>${s.title}</h3>
        <p>${s.description}</p>
      </div>
    `).join("");
  }

  // ── Transcript ──
  const transcriptEl = document.getElementById("transcriptReviewText");
  if (transcriptEl && savedTranscript) {
    transcriptEl.textContent = savedTranscript;
  }
}

// ════════════════════════════════════════════
// TOGGLE EDIT MODE
// Lets user fix transcript before analyzing
// ════════════════════════════════════════════
function toggleEdit() {

  const textEl  = document.getElementById("transcriptText");
  const editBtn = document.getElementById("editBtn");
  const hintEl  = document.getElementById("editHint");

  // Check current state
  const isEditing = textEl.getAttribute("contenteditable") === "true";

  if (!isEditing) {
    // ── Turn edit mode ON ──
    textEl.setAttribute("contenteditable", "true");
    textEl.focus();

    // Move cursor to end of text
    const range = document.createRange();
    const sel   = window.getSelection();
    range.selectNodeContents(textEl);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);

    // Update button
    editBtn.textContent = "✅ Done";
    editBtn.classList.add("active");

    // Show hint
    if (hintEl) hintEl.style.display = "block";

  } else {
    // ── Turn edit mode OFF ──
    textEl.setAttribute("contenteditable", "false");

    // Save corrected text back to transcript variable
    // So the corrected version gets sent to Gemini
    transcript = textEl.textContent.trim();

    // Update button
    editBtn.textContent = "✏️ Edit";
    editBtn.classList.remove("active");

    // Hide hint
    if (hintEl) hintEl.style.display = "none";
  }
}


// ════════════════════════════════════════════
// SHARE RESULT
// ════════════════════════════════════════════
function shareResult() {
  const result =
    JSON.parse(sessionStorage.getItem("analysisResult") || "null");
  if (!result) return;

  const text = `
VoiceMood AI Result 🎙️
Emotion    : ${result.topEmotion}
Confidence : ${result.confidence}%
Time       : ${new Date().toLocaleString()}
  `.trim();

  navigator.clipboard.writeText(text).then(() => {
    alert("Result copied to clipboard!");
  });
}


// ════════════════════════════════════════════
// RESET PAGE
// ════════════════════════════════════════════
function resetPage() {
  isRecording     = false;
  transcript      = "";
  timerSeconds    = 0;
  analyzeBtnShown = false;
  window.location.reload();
}


// ════════════════════════════════════════════
// UI HELPERS
// ════════════════════════════════════════════
function updateUIRecording(recording) {

  const micBtn     = document.getElementById("micBtn");
  const micIcon    = document.getElementById("micIcon");
  const statusText = document.getElementById("statusText");
  const liveWave   = document.getElementById("liveWave");
  const rings      = document.querySelectorAll(".pulse-ring");

  if (recording) {
    if (micBtn)     micBtn.classList.add("recording");
    if (micIcon)    micIcon.textContent = "⏹️";
    if (statusText) {
      statusText.textContent = "Recording... tap to stop";
      statusText.classList.add("recording");
    }
    if (liveWave) liveWave.style.display = "flex";
    rings.forEach(r => r.classList.add("active"));

  } else {
    if (micBtn)     micBtn.classList.remove("recording");
    if (micIcon)    micIcon.textContent = "🎙️";
    if (statusText) {
      statusText.textContent = "Processing your voice...";
      statusText.classList.remove("recording");
    }
    if (liveWave) liveWave.style.display = "none";
    rings.forEach(r => r.classList.remove("active"));

    const analyzeBtn = document.getElementById("analyzeBtn");
    if (analyzeBtn)  analyzeBtn.style.display = "none";
  }
}

function showTranscript(text) {
  const box = document.getElementById("transcriptBox");
  const txt = document.getElementById("transcriptText");
  if (box) box.style.display = "block";
  if (txt) txt.textContent   = text;
}

function showLoading() {
  const toHide = [
    "micArea", "statusText", "timer",
    "liveWave", "transcriptBox", "analyzeBtn"
  ];
  toHide.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = "none";
  });
  const loading = document.getElementById("loadingArea");
  if (loading) loading.style.display = "flex";
}

async function tickLoadStep(stepId) {
  await sleep(900);
  const step = document.getElementById(stepId);
  if (step) step.classList.add("done");
}

function showError(message) {
  const loadingArea = document.getElementById("loadingArea");
  const errorBox    = document.getElementById("errorBox");
  const errorText   = document.getElementById("errorText");
  if (loadingArea) loadingArea.style.display = "none";
  if (errorText)   errorText.textContent     = message;
  if (errorBox)    errorBox.style.display    = "flex";
}


// ════════════════════════════════════════════
// EMOJI MAPPING
// ════════════════════════════════════════════
function getEmoji(emotion) {
  const map = {
    Stressed : "😰",
    Anxious  : "😟",
    Sad      : "😔",
    Calm     : "😌",
    Happy    : "😄",
  };
  return map[emotion] || "😐";
}


// ════════════════════════════════════════════
// UTILITY
// ════════════════════════════════════════════
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}


// ════════════════════════════════════════════
// PAGE DETECTION — auto runs on page load
// ════════════════════════════════════════════
window.addEventListener("DOMContentLoaded", () => {
  if (window.location.pathname.includes("result.html")) {
    loadResultPage();
  }
});