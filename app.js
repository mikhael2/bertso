/**
 * Bertso Ikerketa — Speeded Basque Rhyme Verification Task
 * Aligned with OSF Preregistration (89 stimuli + 2 practice, 500 ms fixation,
 * 1500 ms post-audio deadline, 800 ms timeout warning, 1000 ms blank ITI,
 * ArrowLeft/ArrowRight counterbalanced 50/50, constrained pseudorandomization).
 */

// ============================================================================
// 1. OPTIONAL AUTO-UPLOAD ENDPOINTS (leave blank to use CSV download/email)
// - DataPipe (https://pipe.jspsych.org -> link Google Drive/Zenodo): paste ID
// - OR Google Apps Script Web App URL (see google_apps_script_receiver.gs)
// ============================================================================
const DATAPIPE_EXPERIMENT_ID = "";
const GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwsALr1FwgFyufVFsSr39W9GlK-O8CkvyTk2j_XImA4-bRmvqGTLw0o7koLIfd3FxZL/exec";

// ============================================================================
// 2. TIMING & PARADIGM CONSTANTS
// ============================================================================
const FIXATION_MS = 500;
const DECISION_DEADLINE_MS = 1500;
const TIMEOUT_WARNING_MS = 800;
const PRACTICE_FEEDBACK_MS = 1200;
const ITI_MS = 1000;

// ============================================================================
// 3. STATE
// ============================================================================
const params = new URLSearchParams(window.location.search);
const participantId = (params.get("pid") || generateParticipantId()).replace(/[^a-zA-Z0-9_-]/g, "");
const forcedGroup = params.get("group");
const assignedGroup = (forcedGroup === "A" || forcedGroup === "B")
  ? forcedGroup
  : (Math.random() < 0.5 ? "A" : "B");

// Counterbalanced arrow key mapping:
// Group A: ArrowLeft = bai, ArrowRight = ez
// Group B: ArrowLeft = ez,  ArrowRight = bai
const KEY_MAP = assignedGroup === "A"
  ? { left: "bai", right: "ez" }
  : { left: "ez",  right: "bai" };

const KEY_TEXT = {
  bai: "Bai (Errima)",
  ez: "Ez (Ez du errimarik)",
};

let participantMeta = {
  participant_id: participantId,
  group: assignedGroup,
  age: "",
  gender: "",
  province: "",
  bertsolaritza_listen_1to7: "",
  bertsolaritza_perform_1to7: "",
  headphones: "",
};

let allTrials = [];
let currentTrialIndex = -1;
let currentTrial = null;
let trialStartTime = null;
let deadlineTimeoutId = null;
let sequenceTimerId = null;
let phase = "idle"; // idle | fixation | playing | decision | feedback | iti | paused | done
let pauseRequested = false;
let earlyPressCount = 0;
let recordedData = [];
let latestCsvString = "";

const audioCache = new Map(); // audio_file -> objectURL
let preloadStarted = false;
let audioPlayer = new Audio();
const VOLUME_TEST_FILE = "stimuli/practice/bai_praktika.mp3?v=19";
let volumeTestAudio = new Audio(VOLUME_TEST_FILE);
let isVolumeTesting = false;

// ============================================================================
// 4. DOM REFERENCES
// ============================================================================
const screens = {
  consent: document.getElementById("screenConsent"),
  questionnaire: document.getElementById("screenQuestionnaire"),
  practiceInstructions: document.getElementById("screenPracticeInstructions"),
  listening: document.getElementById("screenListening"),
  decision: document.getElementById("screenDecision"),
  feedback: document.getElementById("screenFeedback"),
  blankIti: document.getElementById("screenBlankIti"),
  intermission: document.getElementById("screenIntermission"),
  paused: document.getElementById("screenPaused"),
  results: document.getElementById("screenResults"),
};

const elTopBar = document.querySelector(".top-bar");
const elPauseBar = document.getElementById("pauseBar");
const elBtnPauseToggle = document.getElementById("btnPauseToggle");
const elPauseProgress = document.getElementById("pauseProgress");
const elBtnResumeExperiment = document.getElementById("btnResumeExperiment");
const elPreloadPill = document.getElementById("preloadPill");
const elConsentForm = document.getElementById("consentForm");
const elConsentError = document.getElementById("consentError");
const elQuestForm = document.getElementById("questionnaireForm");
const elQuestError = document.getElementById("questError");

const elBtnVolumeTest = document.getElementById("btnVolumeTest");
const elVolumeBtnLabel = document.getElementById("volumeBtnLabel");
const elBtnStartPractice = document.getElementById("btnStartPractice");
const elStartPracticeLabel = document.getElementById("startPracticeLabel");
const elStartPracticeHint = document.getElementById("startPracticeHint");

const elInstLeftKey = document.getElementById("instLeftKey");
const elInstRightKey = document.getElementById("instRightKey");
const elRemLeftKey = document.getElementById("remLeftKey");
const elRemRightKey = document.getElementById("remRightKey");
const elLeftKeyMeaning = document.getElementById("leftKeyMeaning");
const elRightKeyMeaning = document.getElementById("rightKeyMeaning");

const elDeadlineTimerBar = document.getElementById("deadlineTimerBar");
const elBtnLeft = document.getElementById("btnLeft");
const elBtnRight = document.getElementById("btnRight");
const elFeedbackTitle = document.getElementById("feedbackTitle");
const elFeedbackDetails = document.getElementById("feedbackDetails");
const elBtnStartExperiment = document.getElementById("btnStartExperiment");

const elUploadBanner = document.getElementById("uploadBanner");
const elUploadStatusText = document.getElementById("uploadStatusText");
const elBtnRetryUpload = document.getElementById("btnRetryUpload");
const elManualExportCard = document.getElementById("manualExportCard");
const elManualExportNote = document.getElementById("manualExportNote");
const elManualSendStep = document.getElementById("manualSendStep");
const elManualSendTitle = document.getElementById("manualSendTitle");
const elManualSendNote = document.getElementById("manualSendNote");
const elBtnDownloadCsv = document.getElementById("btnDownloadCsv");
const elBtnSendEmail = document.getElementById("btnSendEmail");
const elBtnSendWhatsapp = document.getElementById("btnSendWhatsapp");

// ============================================================================
// 5. HELPERS & CONSTRAINED PSEUDORANDOMIZATION
// ============================================================================
function generateParticipantId() {
  const d = new Date();
  const stamp = [
    String(d.getFullYear()).slice(-2),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `B_${stamp}_${rand}`;
}

function setScreen(name) {
  Object.values(screens).forEach((s) => {
    if (s) s.classList.remove("active");
  });
  if (screens[name]) {
    screens[name].classList.add("active");
  }
  const hideBar = ["listening", "decision", "feedback", "blankIti"].includes(name);
  if (elTopBar) {
    elTopBar.classList.toggle("hidden", hideBar);
  }
  updatePauseUi();
}

function updatePauseUi() {
  const inActiveTrials = ["fixation", "playing", "decision", "feedback", "iti"].includes(phase);
  if (elPauseBar) {
    elPauseBar.style.visibility = inActiveTrials ? "visible" : "hidden";
  }
  if (elBtnPauseToggle) {
    elBtnPauseToggle.classList.toggle("queued", pauseRequested);
    elBtnPauseToggle.textContent = pauseRequested
      ? "⏸ Pausa programatuta (erantzun ondoren) [P]"
      : "⏸ Pausa [P]";
  }
}

function togglePauseRequest() {
  if (!["fixation", "playing", "decision", "feedback", "iti"].includes(phase)) return;
  pauseRequested = !pauseRequested;
  updatePauseUi();
}

function enterPauseScreen() {
  clearTimeout(sequenceTimerId);
  clearTimeout(deadlineTimeoutId);
  pauseRequested = false;
  phase = "paused";
  setScreen("paused");
  const doneMain = recordedData.filter((r) => !r.is_practice).length;
  const totalMain = window.EXPERIMENTAL_TRIALS.length;
  if (elPauseProgress) {
    elPauseProgress.textContent = currentTrialIndex < window.PRACTICE_TRIALS.length
      ? `Praktikan pausatuta (${doneMain} / ${totalMain} kopla eginda).`
      : `${doneMain} / ${totalMain} kopla eginda.`;
  }
}

function resumeFromPause() {
  if (phase !== "paused") return;
  pauseRequested = false;
  runTrial(currentTrialIndex);
}

function applyKeyMappingLabels() {
  const leftLabel = KEY_TEXT[KEY_MAP.left];
  const rightLabel = KEY_TEXT[KEY_MAP.right];

  elLeftKeyMeaning.textContent = leftLabel;
  elRightKeyMeaning.textContent = rightLabel;

  elInstLeftKey.textContent = "";
  const strongL = document.createElement("strong");
  strongL.textContent = "[← Ezker gezia]";
  elInstLeftKey.append(strongL, ` = ${leftLabel}`);

  elInstRightKey.textContent = "";
  const strongR = document.createElement("strong");
  strongR.textContent = "[→ Eskuin gezia]";
  elInstRightKey.append(strongR, ` = ${rightLabel}`);

  elRemLeftKey.textContent = `[← Ezker gezia] → ${leftLabel}`;
  elRemRightKey.textContent = `[→ Eskuin gezia] → ${rightLabel}`;
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function isValidCandidate(seq, cand) {
  const n = seq.length;
  if (n === 0) return true;
  const prev = seq[n - 1];

  // No back-to-back identical series/prompt line
  if (cand.series_id === prev.series_id) return false;

  // No immediate consecutive trials of the same slant type (Place/Voicing/Manner)
  const slantTypes = ["Place", "Voicing", "Manner"];
  if (slantTypes.includes(cand.rhyme_type) && cand.rhyme_type === prev.rhyme_type) {
    return false;
  }

  // Max 3 consecutive same depth or same rhyme_type
  if (n >= 3) {
    if (
      seq[n - 1].depth === cand.depth &&
      seq[n - 2].depth === cand.depth &&
      seq[n - 3].depth === cand.depth
    ) {
      return false;
    }
    if (
      seq[n - 1].rhyme_type === cand.rhyme_type &&
      seq[n - 2].rhyme_type === cand.rhyme_type &&
      seq[n - 3].rhyme_type === cand.rhyme_type
    ) {
      return false;
    }
  }
  return true;
}

function generateConstrainedOrder(items) {
  for (let attempt = 0; attempt < 250; attempt++) {
    const remaining = shuffleInPlace([...items]);
    const seq = [];
    let stuck = false;

    while (remaining.length > 0) {
      const validIndices = [];
      for (let i = 0; i < remaining.length; i++) {
        if (isValidCandidate(seq, remaining[i])) {
          validIndices.push(i);
        }
      }
      if (validIndices.length === 0) {
        stuck = true;
        break;
      }
      // Slight preference for placing harder-to-place slant items early without losing randomness
      const pickIdx = validIndices[Math.floor(Math.random() * Math.min(validIndices.length, 6))];
      seq.push(remaining.splice(pickIdx, 1)[0]);
    }
    if (!stuck) return seq;
  }
  // Safe fallback if unconstrained edge arises (should not happen on 89 balanced items)
  return shuffleInPlace([...items]);
}

function buildTrialList() {
  const practice = window.PRACTICE_TRIALS.map((t, i) => ({
    ...t,
    is_practice: true,
    order_pos: i + 1,
  }));
  const exp = generateConstrainedOrder(window.EXPERIMENTAL_TRIALS).map((t, i) => ({
    ...t,
    is_practice: false,
    order_pos: i + 1,
  }));
  allTrials = [...practice, ...exp];
}

// ============================================================================
// 6. AUDIO PRELOADING
// ============================================================================
async function preloadSingle(path) {
  if (audioCache.has(path)) return audioCache.get(path);
  try {
    const resp = await fetch(path, { cache: "force-cache" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    audioCache.set(path, url);
    return url;
  } catch (err) {
    // Fallback to direct path if fetch/CORS fails on file:// opening
    audioCache.set(path, path);
    return path;
  }
}

async function startPreloadPipeline() {
  if (preloadStarted) return;
  preloadStarted = true;

  const priorityList = [
    ...window.PRACTICE_TRIALS.map((t) => t.audio_file),
    ...allTrials.slice(window.PRACTICE_TRIALS.length, window.PRACTICE_TRIALS.length + 8).map((t) => t.audio_file),
  ];
  const restList = allTrials.slice(window.PRACTICE_TRIALS.length + 8).map((t) => t.audio_file);

  let loaded = 0;
  const total = allTrials.length;

  const updateProgress = (priorityDone) => {
    if (elPreloadPill) {
      elPreloadPill.textContent = loaded >= total
        ? `Audioak prest (${total}/${total})`
        : `Audioak kargatzen: ${loaded}/${total}`;
      elPreloadPill.classList.toggle("ready", loaded >= total);
    }
    if (priorityDone && elBtnStartPractice && elBtnStartPractice.disabled) {
      elBtnStartPractice.disabled = false;
      elStartPracticeLabel.textContent = "HASI PRAKTIKA";
      elStartPracticeHint.textContent = "[Zuriunea]";
    }
  };

  await Promise.all(
    priorityList.map((p) =>
      preloadSingle(p).then(() => {
        loaded++;
        updateProgress(false);
      })
    )
  );
  updateProgress(true);

  // Background batches of 6 for remaining couplets
  for (let i = 0; i < restList.length; i += 6) {
    const batch = restList.slice(i, i + 6);
    await Promise.all(
      batch.map((p) =>
        preloadSingle(p).then(() => {
          loaded++;
          updateProgress(true);
        })
      )
    );
  }
}

// ============================================================================
// 7. TRIAL EXECUTION FLOW
// ============================================================================
function startPractice() {
  stopVolumeTest();
  recordedData = [];
  currentTrialIndex = 0;
  runTrial(currentTrialIndex);
}

function startExperiment() {
  currentTrialIndex = window.PRACTICE_TRIALS.length;
  runTrial(currentTrialIndex);
}

function runTrial(index) {
  if (index >= allTrials.length) {
    finishExperiment();
    return;
  }

  currentTrial = allTrials[index];
  earlyPressCount = 0;
  phase = "fixation";
  setScreen("listening");

  const resolvedSrc = audioCache.get(currentTrial.audio_file) || currentTrial.audio_file;
  audioPlayer.src = resolvedSrc;
  audioPlayer.currentTime = 0;

  clearTimeout(sequenceTimerId);
  sequenceTimerId = setTimeout(() => {
    phase = "playing";
    audioPlayer.onended = () => {
      startDecisionWindow();
    };
    audioPlayer.onerror = (err) => {
      console.error("Audio playback error:", currentTrial.audio_file, err);
      startDecisionWindow();
    };
    audioPlayer.play().catch((err) => {
      console.warn("Audio playback blocked:", err);
    });
  }, FIXATION_MS);
}

function clearResponseButtonFocus() {
  if (elBtnLeft) elBtnLeft.blur();
  if (elBtnRight) elBtnRight.blur();
  if (document.activeElement && typeof document.activeElement.blur === "function") {
    document.activeElement.blur();
  }
}

function startDecisionWindow() {
  if (phase !== "playing" && phase !== "fixation") return;
  clearResponseButtonFocus();
  phase = "decision";
  setScreen("decision");
  trialStartTime = performance.now();

  elDeadlineTimerBar.style.transition = "none";
  elDeadlineTimerBar.style.transform = "scaleX(1)";
  void elDeadlineTimerBar.offsetWidth;
  elDeadlineTimerBar.style.transition = `transform ${DECISION_DEADLINE_MS}ms linear`;
  elDeadlineTimerBar.style.transform = "scaleX(0)";

  clearTimeout(deadlineTimeoutId);
  deadlineTimeoutId = setTimeout(() => {
    if (phase === "decision") {
      handleResponse(null, true);
    }
  }, DECISION_DEADLINE_MS);
}

function handleResponse(chosenChoice, timedOut = false) {
  if (phase !== "decision") return;
  clearTimeout(deadlineTimeoutId);
  clearResponseButtonFocus();
  phase = "feedback";

  const rtMs = timedOut ? "" : Math.round(performance.now() - trialStartTime);
  const accepted = timedOut ? "" : (chosenChoice === "bai" ? 1 : 0);

  let isCorrectCatch = "";
  if (currentTrial.is_catch) {
    isCorrectCatch = (!timedOut && chosenChoice === "ez") ? 1 : 0;
  }

  let isPracticeCorrect = false;
  if (currentTrial.is_practice && !timedOut) {
    isPracticeCorrect = chosenChoice === currentTrial.expected_response;
  }

  recordedData.push({
    participant_id: participantMeta.participant_id,
    group: participantMeta.group,
    age: participantMeta.age,
    gender: participantMeta.gender,
    province: participantMeta.province,
    bertsolaritza_listen_1to7: participantMeta.bertsolaritza_listen_1to7,
    bertsolaritza_perform_1to7: participantMeta.bertsolaritza_perform_1to7,
    headphones: participantMeta.headphones,
    trial_index: currentTrialIndex + 1,
    is_practice: currentTrial.is_practice ? 1 : 0,
    couplet_id: currentTrial.couplet_id,
    series_id: currentTrial.series_id,
    depth: currentTrial.depth,
    rhyme_type: currentTrial.rhyme_type,
    chosen_choice: timedOut ? "TIMEOUT" : chosenChoice,
    accepted: accepted,
    rt_ms: rtMs,
    timed_out: timedOut ? 1 : 0,
    is_correct_catch: isCorrectCatch,
    early_presses: earlyPressCount,
    timestamp_iso: new Date().toISOString(),
  });

  if (currentTrial.is_practice) {
    showFeedbackScreen(isPracticeCorrect, timedOut, rtMs, PRACTICE_FEEDBACK_MS);
  } else if (timedOut) {
    showFeedbackScreen(false, true, "", TIMEOUT_WARNING_MS);
  } else {
    runBlankIti();
  }
}

function showFeedbackScreen(isCorrect, timedOut, rtMs, durationMs) {
  setScreen("feedback");
  if (timedOut) {
    elFeedbackTitle.className = "feedback-text-title timeout";
    elFeedbackTitle.textContent = "Beranduegi!";
    elFeedbackDetails.textContent = "Erantzun 1,5 s baino lehen.";
  } else if (isCorrect) {
    elFeedbackTitle.className = "feedback-text-title correct";
    elFeedbackTitle.textContent = "ZUZENA";
    elFeedbackDetails.textContent = `Erreakzio-denbora: ${rtMs} ms`;
  } else {
    elFeedbackTitle.className = "feedback-text-title incorrect";
    elFeedbackTitle.textContent = "OKERRA";
    elFeedbackDetails.textContent = `Erreakzio-denbora: ${rtMs} ms`;
  }

  clearTimeout(sequenceTimerId);
  sequenceTimerId = setTimeout(() => {
    runBlankIti();
  }, durationMs);
}

function runBlankIti() {
  phase = "iti";
  setScreen("blankIti");
  clearTimeout(sequenceTimerId);
  sequenceTimerId = setTimeout(() => {
    advanceTrial();
  }, ITI_MS);
}

function advanceTrial() {
  currentTrialIndex++;
  if (currentTrialIndex === window.PRACTICE_TRIALS.length) {
    pauseRequested = false;
    phase = "intermission";
    setScreen("intermission");
  } else if (currentTrialIndex >= allTrials.length) {
    pauseRequested = false;
    finishExperiment();
  } else if (pauseRequested) {
    enterPauseScreen();
  } else {
    runTrial(currentTrialIndex);
  }
}

// ============================================================================
// 8. CSV GENERATION & AUTO-UPLOAD
// ============================================================================
function csvEscape(val) {
  if (val === null || val === undefined) return "";
  const s = String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function buildCsvString() {
  if (recordedData.length === 0) return "";
  const headers = Object.keys(recordedData[0]);
  const lines = [
    headers.join(","),
    ...recordedData.map((r) => headers.map((h) => csvEscape(r[h])).join(",")),
  ];
  return lines.join("\n");
}

async function uploadData(csvStr, filename) {
  if (DATAPIPE_EXPERIMENT_ID) {
    const res = await fetch("https://pipe.jspsych.org/api/data/", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "*/*" },
      body: JSON.stringify({
        experimentID: DATAPIPE_EXPERIMENT_ID,
        filename,
        data: csvStr,
      }),
    });
    if (!res.ok) throw new Error(`DataPipe HTTP ${res.status}`);
    return "DataPipe";
  }

  if (GOOGLE_SCRIPT_URL) {
    const res = await fetch(GOOGLE_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        filename,
        participant_id: participantMeta.participant_id,
        csv: csvStr,
      }),
    });
    if (!res.ok) throw new Error(`Google Script HTTP ${res.status}`);
    const payload = await res.json();
    if (!payload || payload.status !== "ok") {
      throw new Error((payload && payload.message) || "Google Script returned error");
    }
    return "Google";
  }

  return null;
}

async function attemptAutoUpload() {
  const filename = `bertso_${participantMeta.participant_id}.csv`;
  elBtnRetryUpload.style.display = "none";

  if (!DATAPIPE_EXPERIMENT_ID && !GOOGLE_SCRIPT_URL) {
    elUploadBanner.style.display = "none";
    elManualExportCard.style.display = "flex";
    elManualSendStep.style.display = "flex";
    elManualExportNote.textContent = "Sakatu botoia zure emaitzen CSV fitxategia ordenagailuan gordetzeko:";
    elManualSendTitle.textContent = "Bidali fitxategia Mikhaeli";
    elManualSendNote.textContent = "Ondoren, bidali deskargatutako CSV fitxategia honako bide hauetako batez:";
    return;
  }

  elManualExportCard.style.display = "none";
  elUploadBanner.style.display = "flex";
  elUploadBanner.className = "upload-banner";
  elUploadStatusText.textContent = "Zure erantzunak automatikoki gordetzen ari gara... Ez itxi leihoa.";

  try {
    await uploadData(latestCsvString, filename);
    uploadCompleted = true;
    elUploadBanner.className = "upload-banner success";
    elUploadStatusText.textContent =
      "✓ Eskerrik asko! Zure erantzunak automatikoki gorde dira. Leiho hau itxi dezakezu.";
    elManualExportCard.style.display = "none";
  } catch (err) {
    console.error("Auto upload failed:", err);
    elUploadBanner.className = "upload-banner warning";
    elUploadStatusText.textContent =
      "Ezin izan dira datuak automatikoki bidali. Deskargatu CSV fitxategia eta bidali beheko bideetako batez.";
    elManualExportCard.style.display = "flex";
    elManualSendStep.style.display = "flex";
    elManualExportNote.textContent =
      "Babes-kopia gisa (bidalketa automatikoak huts egin du), deskargatu zure emaitzen CSV fitxategia:";
    elManualSendTitle.textContent = "Bidali fitxategia Mikhaeli";
    elManualSendNote.textContent =
      "Bidalketa automatikoak huts egin du; bidali deskargatutako CSV fitxategia honako bide hauetako batez:";
    elBtnRetryUpload.style.display = "inline-block";
  }
}

let uploadCompleted = false;
let partialBeaconSent = false;

window.addEventListener("pagehide", () => {
  if (uploadCompleted || partialBeaconSent || phase === "done") return;
  const mainCount = recordedData.filter((r) => !r.is_practice).length;
  if (mainCount < 1) return;
  const csvStr = buildCsvString();
  const partialFilename = `bertso_${participantMeta.participant_id}_INCOMPLETE.csv`;

  if (GOOGLE_SCRIPT_URL && navigator.sendBeacon) {
    const body = JSON.stringify({
      filename: partialFilename,
      participant_id: participantMeta.participant_id,
      csv: csvStr,
    });
    navigator.sendBeacon(GOOGLE_SCRIPT_URL, new Blob([body], { type: "text/plain;charset=utf-8" }));
    partialBeaconSent = true;
  } else if (DATAPIPE_EXPERIMENT_ID) {
    fetch("https://pipe.jspsych.org/api/data/", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        experimentID: DATAPIPE_EXPERIMENT_ID,
        filename: partialFilename,
        data: csvStr,
      }),
    }).catch(() => {});
    partialBeaconSent = true;
  }
});

function finishExperiment() {
  phase = "done";
  setScreen("results");
  latestCsvString = buildCsvString();

  const pid = participantMeta.participant_id;
  const emailSubject = encodeURIComponent(`Bertso Ikerketa - Emaitzak [${pid}]`);
  const emailBody = encodeURIComponent(
    `Kaixo Mikhael,\n\nHemen dituzu nire bertso-errima esperimentuko emaitzak (${pid}).\n\n(Deskargatutako CSV fitxategia mezu honetan atxikita dago.)\n\n--- Datuak ---\n${latestCsvString}\n`
  );
  elBtnSendEmail.href = `mailto:mikhaelhayes@icloud.com?subject=${emailSubject}&body=${emailBody}`;

  const whatsappText = encodeURIComponent(
    `Kaixo Mikhael! Bertso-errima esperimentua amaitu dut (${pid}). Deskargatutako CSV fitxategia bidaltzen dizut.`
  );
  elBtnSendWhatsapp.href = `https://wa.me/?text=${whatsappText}`;

  attemptAutoUpload();
}

function downloadCsv() {
  const csvStr = latestCsvString || buildCsvString();
  const blob = new Blob([csvStr], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `bertso_${participantMeta.participant_id}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ============================================================================
// 9. VOLUME TEST & UI EVENT LISTENERS
// ============================================================================
function stopVolumeTest() {
  if (isVolumeTesting) {
    volumeTestAudio.pause();
    volumeTestAudio.currentTime = 0;
    isVolumeTesting = false;
    elVolumeBtnLabel.textContent = "🔊 Probatu bolumena";
  }
}

elBtnVolumeTest.addEventListener("click", () => {
  if (isVolumeTesting) {
    stopVolumeTest();
    return;
  }
  isVolumeTesting = true;
  elVolumeBtnLabel.textContent = "⏹ Gelditu lagina";
  const resolvedVolSrc = audioCache.get(VOLUME_TEST_FILE) || VOLUME_TEST_FILE;
  if (resolvedVolSrc.startsWith("blob:") && volumeTestAudio.src !== resolvedVolSrc) {
    volumeTestAudio.src = resolvedVolSrc;
  }
  volumeTestAudio.currentTime = 0;
  volumeTestAudio.onended = () => {
    isVolumeTesting = false;
    elVolumeBtnLabel.textContent = "🔊 Probatu bolumena";
  };
  volumeTestAudio.play().catch((err) => {
    console.warn("Volume test error:", err);
    stopVolumeTest();
  });
});

elConsentForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!elConsentForm.checkValidity()) {
    elConsentError.textContent = "Mesedez, markatu hiru laukiak jarraitu ahal izateko.";
    return;
  }
  elConsentError.textContent = "";
  setScreen("questionnaire");
  startPreloadPipeline();
});

elQuestForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!elQuestForm.checkValidity()) {
    elQuestError.textContent = "Mesedez, bete eremu guztiak jarraitu aurretik (adina 18–110 artean).";
    return;
  }
  elQuestError.textContent = "";
  const listenEl = document.querySelector('input[name="bertsoListen"]:checked');
  const performEl = document.querySelector('input[name="bertsoPerform"]:checked');
  participantMeta = {
    ...participantMeta,
    age: document.getElementById("inputAge").value.trim(),
    gender: document.getElementById("selectGender").value,
    province: document.getElementById("selectProvince").value,
    bertsolaritza_listen_1to7: listenEl ? listenEl.value : "",
    bertsolaritza_perform_1to7: performEl ? performEl.value : "",
    headphones: document.getElementById("selectHeadphones").value,
  };
  setScreen("practiceInstructions");
  startPreloadPipeline();
});

elBtnStartPractice.addEventListener("click", () => {
  if (!elBtnStartPractice.disabled) startPractice();
});

elBtnStartExperiment.addEventListener("click", startExperiment);
elBtnPauseToggle.addEventListener("click", () => {
  elBtnPauseToggle.blur();
  togglePauseRequest();
});
elBtnResumeExperiment.addEventListener("click", resumeFromPause);
elBtnDownloadCsv.addEventListener("click", downloadCsv);
elBtnRetryUpload.addEventListener("click", attemptAutoUpload);

elBtnLeft.addEventListener("click", () => {
  if (phase === "decision") handleResponse(KEY_MAP.left, false);
});

elBtnRight.addEventListener("click", () => {
  if (phase === "decision") handleResponse(KEY_MAP.right, false);
});

window.addEventListener("keydown", (e) => {
  if (!e.repeat && (e.key === "p" || e.key === "P")) {
    if (phase === "paused") {
      e.preventDefault();
      resumeFromPause();
      return;
    }
    if (["fixation", "playing", "decision", "feedback", "iti"].includes(phase)) {
      e.preventDefault();
      togglePauseRequest();
      return;
    }
  }

  if (phase === "paused" && e.code === "Space") {
    e.preventDefault();
    resumeFromPause();
    return;
  }

  const isArrow = e.key === "ArrowLeft" || e.key === "ArrowRight";

  // During fixation or audio playback: explicitly ignore arrows (prevent scrolling & log early press)
  if ((phase === "fixation" || phase === "playing") && isArrow) {
    e.preventDefault();
    earlyPressCount++;
    return;
  }

  if (phase === "decision") {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      handleResponse(KEY_MAP.left, false);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      handleResponse(KEY_MAP.right, false);
    }
    return;
  }

  if (screens.practiceInstructions.classList.contains("active") && e.code === "Space") {
    if (document.activeElement !== elBtnVolumeTest && !elBtnStartPractice.disabled) {
      e.preventDefault();
      startPractice();
    }
    return;
  }

  if (screens.intermission.classList.contains("active") && (e.code === "Space" || e.code === "Enter")) {
    e.preventDefault();
    startExperiment();
  }
});

// Initialize on load
buildTrialList();
applyKeyMappingLabels();
