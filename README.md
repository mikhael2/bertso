# Errima-erabaki Lana — Bertsolaritza

Live experiment repository for **https://mikhael2.github.io/bertso-rhyme-task/**.

## Design Summary
- **Stimuli**: 89 mono `-23 LUFS` (`48 kHz`) MP3 couplets recorded by Sebastian Lizaso (`71` experimental across 3 Depths × 4 Contrast Types + `18` deliberate non-rhyme catch controls), plus `2` normalized practice anchor trials.
- **Timing**: `500 ms` fixation cross (`+`) → couplet playback (`←` / `→` ignored during audio) → **`1500 ms`** decision window (*Errimatzen du?*) → `800 ms` *Beranduegi!* warning on timeouts → `1000 ms` blank ITI.
- **Keys & Counterbalancing**: `ArrowLeft` (`←`) and `ArrowRight` (`→`), counterbalanced 50/50 across participants (`Group A`: `← Bai / → Ez`; `Group B`: `← Ez / → Bai`).
- **Pseudorandomization**: At most 3 consecutive trials with the same depth or contrast type, no immediate back-to-back slant types (`Place`, `Voicing`, `Manner`), and no back-to-back repeated prompt lines.
- **Automated Collection Options** (`app.js`): Set `DATAPIPE_EXPERIMENT_ID` (from [pipe.jspsych.org](https://pipe.jspsych.org) linked to Google Drive/Zenodo) or `GOOGLE_SCRIPT_URL` (using `google_apps_script_receiver.gs`) for zero-effort automatic upload, with CSV download / email fallback if unconfigured or offline.
