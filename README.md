# Syllabus Calendar Sync — Chrome Extension

A Chrome extension that reads your course syllabus (from Canvas, Blackboard, Moodle, or a PDF) and lets you add important academic dates directly to **Google Calendar** with one click.

## What it detects

| Category | Examples |
|---|---|
| 📝 Exams | Midterm, Final, Quiz, Assessment |
| 📌 Assignments | Homework, Paper, Project, Essay, Lab Report, Due dates |
| 🚌 Field Trips | Site visits, Excursions, Off-campus activities |
| 🔬 Labs | Lab sessions, Lab practicals |

Random dates (copyright years, page footers, etc.) are **filtered out** — only dates with academic context are shown.

---

## Setup (one-time)

### Step 1 — Download PDF.js

```bash
cd extension
bash setup.sh
```

This downloads the PDF.js library into `extension/lib/`. Required for parsing PDF syllabi.

### Step 2 — Google Cloud OAuth Setup

The extension needs a Google OAuth Client ID to add events to your calendar.

1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Create a new project (or use an existing one)
3. Enable the **Google Calendar API**:
   - Go to *APIs & Services → Library*
   - Search "Google Calendar API" → Enable
4. Create OAuth credentials:
   - Go to *APIs & Services → Credentials*
   - Click *Create Credentials → OAuth 2.0 Client ID*
   - Choose **Chrome Extension** as the application type
   - For "Item ID", enter the extension's ID (see Step 3 below)
5. Copy the generated **Client ID**
6. Open `extension/manifest.json` and replace:
   ```json
   "client_id": "YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com"
   ```
   with your actual Client ID.
7. While your app is in testing mode, add your Google account as a **Test User** under *OAuth consent screen → Test users*.

### Step 3 — Load the Extension in Chrome

1. Open Chrome and go to `chrome://extensions`
2. Enable **Developer mode** (toggle in top-right)
3. Click **Load unpacked**
4. Select the `extension/` folder from this repo
5. Note the Extension ID shown — you'll need it for Step 2 above (the OAuth credentials)

> After updating the Client ID in manifest.json, click the **refresh icon** on the extension card in `chrome://extensions`.

---

## Usage

1. Navigate to your syllabus page on Canvas, Blackboard, Moodle, or open a PDF syllabus in Chrome
2. Click the **Syllabus Sync** extension icon in the toolbar
3. Click **Parse Syllabus**
4. A checklist of detected dates appears — review and select the events you want
5. Use the category filter tabs to focus on Exams, Assignments, etc.
6. Click **Add Selected to Google Calendar**
7. Sign in with Google when prompted (first time only)
8. Events appear in your Google Calendar! ✅

---

## Tips

- **PDF behind login?** Download the PDF first, then open the downloaded file and parse it.
- **Missing dates?** The extension filters for dates with academic keywords nearby. If a date is missed, check that the surrounding text contains words like "exam", "due", "assignment", etc.
- **Canvas pages:** Works best on the Syllabus page (`/courses/.../assignments/syllabus`). Some LMS pages load content dynamically — wait for the page to fully load before parsing.
- **Event times:** Exams and field trips are added as 10:00 AM – 12:00 PM blocks (adjustable in Google Calendar). Due dates are added as all-day events.

---

## File Structure

```
extension/
├── manifest.json       # Chrome extension config (add your Client ID here)
├── background.js       # Service worker: OAuth, Calendar API, PDF parsing
├── content.js          # Page text extraction + date highlighting
├── dateParser.js       # Date regex + keyword categorization engine
├── popup.html          # Extension popup UI
├── popup.js            # Popup logic
├── popup.css           # Styles
├── setup.sh            # Downloads PDF.js library
├── lib/                # PDF.js files (created by setup.sh)
│   ├── pdf.min.js
│   └── pdf.worker.min.js
└── icons/              # Extension icons
```

---

## Troubleshooting

| Problem | Solution |
|---|---|
| "invalid_client" error | Double-check the Client ID in manifest.json and reload the extension |
| No dates found | Make sure you're on the actual syllabus page with visible text |
| PDF parsing fails | The PDF may be locked or require authentication — download it first |
| Events not appearing in calendar | Check Google Calendar for the correct date; events default to 10 AM |
| Extension not signing in | Make sure your Google account is added as a Test User in Cloud Console |
