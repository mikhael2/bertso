/**
 * Zero-Cost Google Drive + Live Summary Sheet Receiver
 * Saves each participant's full trial-by-trial CSV inside Google Drive folder
 * "Bertso_Rhyme_Data" AND appends one live summary row per session into a
 * Google Sheet named "Bertso_Summary_Tracker" inside that same folder,
 * flagging OSF-preregistered exclusion criteria automatically:
 *   - Incomplete session (< 89 main trials or closed mid-task) -> INCOMPLETE
 *   - Catch trial accuracy < 75% (< 14/18) OR timeout rate > 40% -> EXCLUDE
 *   - Otherwise -> INCLUDE
 *
 * Update / Setup steps (on https://script.google.com):
 * 1. Replace everything in Code.gs with this file and save (Cmd+S).
 * 2. In the top toolbar dropdown, select "setupAuthorizeTracker" and click Run once
 *    (this upgrades any existing header row and keeps Google Sheets permission).
 * 3. Click Deploy -> Manage deployments -> Edit (pencil icon) ->
 *    Version: "New version" -> Deploy (keeps your existing Web app URL).
 */

const FOLDER_NAME = "Bertso_Rhyme_Data";
const SUMMARY_SHEET_NAME = "Bertso_Summary_Tracker";
const EXPECTED_MAIN_TRIALS = 89;
const MIN_CATCH_ACC_PCT = 75.0;
const MAX_TIMEOUT_PCT = 40.0;

const SUMMARY_HEADERS = [
  "submitted_at",
  "participant_id",
  "status",
  "exclude_reasons",
  "group",
  "age",
  "gender",
  "province",
  "bertso_listen_1to7",
  "bertso_perform_1to7",
  "headphones",
  "main_trials",
  "timeouts",
  "timeout_rate_pct",
  "catch_acc_pct",
  "perfect_bai_pct",
  "median_rt_ms",
  "early_presses_total",
  "csv_filename",
];

function computeStatusAndReasons_(mainTrials, catchPct, timeoutRatePct, filename) {
  const isIncompleteFile = String(filename || "").indexOf("_INCOMPLETE") !== -1;
  const reasons = [];
  if (isIncompleteFile || Number(mainTrials) < EXPECTED_MAIN_TRIALS) {
    reasons.push("INCOMPLETE (" + Number(mainTrials) + "/" + EXPECTED_MAIN_TRIALS + ")");
  }
  if (catchPct !== "" && !isNaN(Number(catchPct)) && Number(catchPct) < MIN_CATCH_ACC_PCT) {
    reasons.push("LOW_CATCH (<75%)");
  }
  if (timeoutRatePct !== "" && !isNaN(Number(timeoutRatePct)) && Number(timeoutRatePct) > MAX_TIMEOUT_PCT) {
    reasons.push("HIGH_TIMEOUT (>40%)");
  }

  let status = "INCLUDE";
  if (isIncompleteFile || Number(mainTrials) < EXPECTED_MAIN_TRIALS) {
    status = "INCOMPLETE";
  } else if (reasons.length > 0) {
    status = "EXCLUDE";
  }
  return { status: status, exclude_reasons: reasons.join("; ") };
}

function colLetter_(name) {
  const idx = SUMMARY_HEADERS.indexOf(name);
  if (idx < 0) throw new Error("Unknown summary header: " + name);
  return String.fromCharCode(65 + idx);
}

function ensureRowHighlightRules_(sheet) {
  const statusCol = colLetter_("status");
  const timeoutCol = colLetter_("timeout_rate_pct");
  const catchCol = colLetter_("catch_acc_pct");
  const fullRowsRange = sheet.getRange(2, 1, Math.max(sheet.getMaxRows() - 1, 1), SUMMARY_HEADERS.length);

  // Clear static cell backgrounds on data rows so Conditional Formatting styles whole rows cleanly
  fullRowsRange.setBackground(null).setFontColor(null);

  const ruleIncomplete = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied("=$" + statusCol + '2="INCOMPLETE"')
    .setBackground("#fef7e0")
    .setFontColor("#7f6000")
    .setRanges([fullRowsRange])
    .build();

  const ruleExclude = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied(
      "=OR($" + statusCol + '2="EXCLUDE", AND(ISNUMBER($' + catchCol + "2), $" + catchCol + "2<" + MIN_CATCH_ACC_PCT + "), AND(ISNUMBER($" + timeoutCol + "2), $" + timeoutCol + "2>" + MAX_TIMEOUT_PCT + "))"
    )
    .setBackground("#fce8e6")
    .setFontColor("#a50e0e")
    .setRanges([fullRowsRange])
    .build();

  const ruleInclude = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied("=$" + statusCol + '2="INCLUDE"')
    .setBackground("#e6f4ea")
    .setFontColor("#137333")
    .setRanges([fullRowsRange])
    .build();

  sheet.setConditionalFormatRules([ruleIncomplete, ruleExclude, ruleInclude]);
}

function styleStatusCell_(sheet, rowIdx) {
  const colIdx = SUMMARY_HEADERS.indexOf("status") + 1;
  if (colIdx >= 1) {
    sheet.getRange(rowIdx, colIdx).setFontWeight("bold");
  }
}

function getOrCreateFolder_() {
  const folders = DriveApp.getFoldersByName(FOLDER_NAME);
  return folders.hasNext() ? folders.next() : DriveApp.createFolder(FOLDER_NAME);
}

function getOrCreateSummarySheet_(folder, forceRules) {
  const files = folder.getFilesByName(SUMMARY_SHEET_NAME);
  let ss = null;
  while (files.hasNext()) {
    const file = files.next();
    if (file.getMimeType() === MimeType.GOOGLE_SHEETS) {
      ss = SpreadsheetApp.openById(file.getId());
      break;
    }
  }
  if (!ss) {
    ss = SpreadsheetApp.create(SUMMARY_SHEET_NAME);
    DriveApp.getFileById(ss.getId()).moveTo(folder);
  }
  const sheet = ss.getSheets()[0];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(SUMMARY_HEADERS);
    sheet.getRange(1, 1, 1, SUMMARY_HEADERS.length).setFontWeight("bold");
    sheet.setFrozenRows(1);
    ensureRowHighlightRules_(sheet);
    return sheet;
  }

  const lastCol = sheet.getLastColumn();
  const existingHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map((h) => String(h).trim());
  const headersMatch =
    existingHeaders.length === SUMMARY_HEADERS.length &&
    SUMMARY_HEADERS.every((h, i) => existingHeaders[i] === h);

  if (!headersMatch) {
    const lastRow = sheet.getLastRow();
    const oldData = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, lastCol).getValues() : [];
    const oldIdx = {};
    existingHeaders.forEach((h, i) => {
      oldIdx[h] = i;
    });

    const migrated = [SUMMARY_HEADERS];
    for (let r = 0; r < oldData.length; r++) {
      const row = oldData[r];
      const byName = (h) => (oldIdx[h] !== undefined && oldIdx[h] < row.length ? row[oldIdx[h]] : "");
      const mTrials = Number(byName("main_trials") || 0);
      const tOuts = Number(byName("timeouts") || 0);
      const tRate = mTrials > 0 ? Math.round((tOuts / mTrials) * 1000) / 10 : "";
      const cPct = byName("catch_acc_pct");
      const fName = byName("csv_filename");
      const meta = computeStatusAndReasons_(mTrials, cPct, tRate, fName);
      migrated.push(
        SUMMARY_HEADERS.map((h) => {
          if (h === "status") return meta.status;
          if (h === "exclude_reasons") return meta.exclude_reasons;
          if (h === "timeout_rate_pct") return tRate;
          if (h === "bertso_listen_1to7") {
            const v = byName("bertso_listen_1to7");
            return v !== "" ? v : byName("bertsolaritza_1to7");
          }
          if (h === "province") {
            const p = byName("province");
            return p !== "" ? p : byName("dialect");
          }
          return byName(h);
        })
      );
    }

    sheet.clear();
    sheet.getRange(1, 1, migrated.length, SUMMARY_HEADERS.length).setValues(migrated);
    sheet.getRange(1, 1, 1, SUMMARY_HEADERS.length).setFontWeight("bold");
    sheet.setFrozenRows(1);
    for (let r = 1; r < migrated.length; r++) {
      styleStatusCell_(sheet, r + 1);
    }
    ensureRowHighlightRules_(sheet);
  } else if (forceRules || sheet.getConditionalFormatRules().length < 3) {
    ensureRowHighlightRules_(sheet);
  }
  return sheet;
}

/** Run once manually in the Apps Script editor to authorize Sheets & install dynamic row highlights. */
function setupAuthorizeTracker() {
  const folder = getOrCreateFolder_();
  const sheet = getOrCreateSummarySheet_(folder, true);
  Logger.log("Tracker ready: " + sheet.getParent().getUrl());
  return sheet.getParent().getUrl();
}

function buildSummaryRow_(csvText, filename, fallbackPid) {
  const nowIso = new Date().toISOString();
  const rows = csvText && csvText.trim() ? Utilities.parseCsv(csvText) : [];
  if (rows.length < 2) {
    const meta = computeStatusAndReasons_(0, "", "", filename);
    return [nowIso, fallbackPid || "", meta.status, meta.exclude_reasons, "", "", "", "", "", "", "", 0, 0, "", "", "", "", 0, filename];
  }

  const headers = rows[0];
  const col = {};
  for (let i = 0; i < headers.length; i++) {
    col[String(headers[i]).trim()] = i;
  }
  const get = (r, name) => (col[name] !== undefined && col[name] < r.length ? String(r[col[name]]) : "");

  const first = rows[1];
  const pid = get(first, "participant_id") || fallbackPid || "";

  let mainTrials = 0;
  let timeouts = 0;
  let catchTotal = 0;
  let catchCorrect = 0;
  let perfTotal = 0;
  let perfBai = 0;
  let earlyTotal = 0;
  const rts = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (get(r, "is_practice") === "1") continue;
    mainTrials++;

    const timedOut = get(r, "timed_out") === "1" || get(r, "chosen_choice") === "TIMEOUT";
    if (timedOut) timeouts++;

    const rtype = get(r, "rhyme_type");
    if (rtype === "Catch") {
      catchTotal++;
      if (!timedOut && get(r, "chosen_choice") === "ez") catchCorrect++;
    } else if (rtype === "Perfect") {
      perfTotal++;
      if (!timedOut && get(r, "accepted") === "1") perfBai++;
    }

    const rtVal = Number(get(r, "rt_ms"));
    if (!timedOut && !isNaN(rtVal) && rtVal > 0) rts.push(rtVal);

    const earlyVal = Number(get(r, "early_presses"));
    if (!isNaN(earlyVal)) earlyTotal += earlyVal;
  }

  rts.sort((a, b) => a - b);
  let medianRt = "";
  if (rts.length > 0) {
    const mid = Math.floor(rts.length / 2);
    medianRt = rts.length % 2 === 1 ? rts[mid] : Math.round((rts[mid - 1] + rts[mid]) / 2);
  }

  const timeoutRatePct = mainTrials > 0 ? Math.round((timeouts / mainTrials) * 1000) / 10 : "";
  const catchPct = catchTotal > 0 ? Math.round((catchCorrect / catchTotal) * 1000) / 10 : "";
  const perfPct = perfTotal > 0 ? Math.round((perfBai / perfTotal) * 1000) / 10 : "";
  const meta = computeStatusAndReasons_(mainTrials, catchPct, timeoutRatePct, filename);

  return [
    nowIso,
    pid,
    meta.status,
    meta.exclude_reasons,
    get(first, "group"),
    get(first, "age"),
    get(first, "gender"),
    get(first, "province") || get(first, "dialect"),
    get(first, "bertsolaritza_listen_1to7") || get(first, "bertsolaritza_1to7"),
    get(first, "bertsolaritza_perform_1to7"),
    get(first, "headphones"),
    mainTrials,
    timeouts,
    timeoutRatePct,
    catchPct,
    perfPct,
    medianRt,
    earlyTotal,
    filename,
  ];
}

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    const filename = String(payload.filename || ("bertso_" + Date.now() + ".csv")).replace(/[^a-zA-Z0-9._-]/g, "_");
    const csvText = String(payload.csv || "");

    const folder = getOrCreateFolder_();
    folder.createFile(filename, csvText, MimeType.CSV);

    let sheetUpdated = false;
    let sheetError = "";
    const lock = LockService.getScriptLock();
    try {
      lock.waitLock(15000);
      const sheet = getOrCreateSummarySheet_(folder);
      const summaryRow = buildSummaryRow_(csvText, filename, payload.participant_id);
      sheet.appendRow(summaryRow);
      styleStatusCell_(sheet, sheet.getLastRow());
      sheetUpdated = true;
    } catch (sheetErr) {
      sheetError = String(sheetErr);
    } finally {
      lock.releaseLock();
    }

    return ContentService
      .createTextOutput(JSON.stringify({
        status: "ok",
        filename: filename,
        sheet_updated: sheetUpdated,
        sheet_error: sheetError,
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: "error", message: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
