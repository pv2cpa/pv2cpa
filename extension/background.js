/**
 * background.js — Service Worker
 * Handles: OAuth token management, Google Calendar API calls, PDF text extraction.
 */

// ---------------------------------------------------------------------------
// PDF.js setup — imported as a classic script in the service worker
// ---------------------------------------------------------------------------
let pdfjsLib = null;

function ensurePdfJs() {
  if (pdfjsLib) return true;
  try {
    importScripts('lib/pdf.min.js');
    pdfjsLib = globalThis.pdfjsLib;
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
    return true;
  } catch (e) {
    console.warn('PDF.js not loaded — PDF parsing unavailable:', e);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Message router
// ---------------------------------------------------------------------------
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const { type } = message;

  if (type === 'getPageText') {
    handleGetPageText(message.tabId).then(sendResponse).catch(err =>
      sendResponse({ error: err.message })
    );
    return true; // async
  }

  if (type === 'parsePdf') {
    handleParsePdf(message.url).then(sendResponse).catch(err =>
      sendResponse({ error: err.message })
    );
    return true;
  }

  if (type === 'addCalendarEvent') {
    handleAddCalendarEvent(message.event).then(sendResponse).catch(err =>
      sendResponse({ error: err.message })
    );
    return true;
  }

  if (type === 'getAuthStatus') {
    handleGetAuthStatus().then(sendResponse).catch(err =>
      sendResponse({ signedIn: false, error: err.message })
    );
    return true;
  }

  if (type === 'signOut') {
    handleSignOut().then(sendResponse).catch(err =>
      sendResponse({ error: err.message })
    );
    return true;
  }
});

// ---------------------------------------------------------------------------
// Extract text from an HTML page via scripting API
// ---------------------------------------------------------------------------
async function handleGetPageText(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      // Try to grab meaningful content — prefer main/article/section, fall back to body
      const main =
        document.querySelector('main') ||
        document.querySelector('article') ||
        document.querySelector('[role="main"]') ||
        document.querySelector('.course-content') || // Canvas
        document.querySelector('#courseMenuItems') || // Blackboard
        document.querySelector('.course-info') ||
        document.body;
      return main ? main.innerText : document.body.innerText;
    },
  });
  const text = results?.[0]?.result;
  if (!text) throw new Error('Could not extract text from page.');
  return { text };
}

// ---------------------------------------------------------------------------
// Parse a PDF from a URL using PDF.js
// ---------------------------------------------------------------------------
async function handleParsePdf(url) {
  if (!ensurePdfJs()) {
    throw new Error(
      'PDF.js library not found. Run setup.sh to download it, then reload the extension.'
    );
  }

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch PDF (${response.status}). It may require login.`);
  }
  const arrayBuffer = await response.arrayBuffer();

  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const textParts = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items.map(item => item.str).join(' ');
    textParts.push(pageText);
  }

  return { text: textParts.join('\n') };
}

// ---------------------------------------------------------------------------
// Google Calendar OAuth token helpers
// ---------------------------------------------------------------------------
async function getToken(interactive = false) {
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive }, token => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(token);
      }
    });
  });
}

async function handleGetAuthStatus() {
  try {
    const token = await getToken(false);
    return { signedIn: !!token };
  } catch {
    return { signedIn: false };
  }
}

async function handleSignOut() {
  const token = await getToken(false).catch(() => null);
  if (token) {
    await new Promise(resolve => chrome.identity.removeCachedAuthToken({ token }, resolve));
    // Also revoke on Google's side
    await fetch(`https://accounts.google.com/o/oauth2/revoke?token=${token}`).catch(() => {});
  }
  return { success: true };
}

// ---------------------------------------------------------------------------
// Add a single event to Google Calendar
// ---------------------------------------------------------------------------
async function handleAddCalendarEvent(eventData) {
  const token = await getToken(true); // interactive: prompt sign-in if needed

  const { title, description, date, category } = eventData;
  const d = new Date(date); // date is serialized as ISO string from popup

  let calEvent;

  if (category === 'assignment') {
    // All-day event for due dates
    const dateStr = formatDateLocal(d);
    calEvent = {
      summary: title,
      description,
      start: { date: dateStr },
      end: { date: dateStr },
    };
  } else {
    // Timed event (default 10:00 AM – 12:00 PM, user can adjust)
    const startISO = formatDateTimeLocal(d, 10, 0);
    const endISO = formatDateTimeLocal(d, 12, 0);
    calEvent = {
      summary: title,
      description,
      start: { dateTime: startISO, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      end: { dateTime: endISO, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    };
  }

  const response = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(calEvent),
    }
  );

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    const msg = errBody?.error?.message || `HTTP ${response.status}`;
    throw new Error(`Calendar API error: ${msg}`);
  }

  const created = await response.json();
  return { success: true, eventId: created.id, link: created.htmlLink };
}

// ---------------------------------------------------------------------------
// Date formatting helpers
// ---------------------------------------------------------------------------
function formatDateLocal(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateTimeLocal(d, hour, minute) {
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(hour).padStart(2, '0');
  const min = String(minute).padStart(2, '0');
  return `${y}-${mo}-${day}T${h}:${min}:00`;
}
