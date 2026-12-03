/**
 * Optional Zero-Cost Google Apps Script Receiver
 * Saves participant CSV submissions into a Google Drive folder and appends
 * session metadata to a Google Sheet.
 *
 * Setup (2 minutes):
 * 1. Open https://script.google.com -> New project -> paste this file.
 * 2. Click Deploy -> New deployment -> Web app -> Execute as: "Me",
 *    Who has access: "Anyone" -> Deploy -> Copy the Web app URL.
 * 3. Paste that URL into GOOGLE_SCRIPT_URL in app.js and push to GitHub Pages.
 */

const FOLDER_NAME = "Bertso_Rhyme_Data";

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    const filename = String(payload.filename || ("bertso_" + Date.now() + ".csv")).replace(/[^a-zA-Z0-9._-]/g, "_");
    const csvText = String(payload.csv || "");

    const folders = DriveApp.getFoldersByName(FOLDER_NAME);
    const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(FOLDER_NAME);
    folder.createFile(filename, csvText, MimeType.CSV);

    return ContentService
      .createTextOutput(JSON.stringify({ status: "ok", filename: filename }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: "error", message: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
