/**
 * popup.js — Popup logic
 * Orchestrates: tab detection → text extraction → date parsing → event display → calendar upload
 */

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let currentTab = null;
let allEvents = []; // Array of parsed events
let activeCategory = 'all';

// ---------------------------------------------------------------------------
// DOM refs
// ---------------------------------------------------------------------------
const $ = id => document.getElementById(id);

const sections = {
  parse: $('section-parse'),
  events: $('section-events'),
  results: $('section-results'),
};

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', async () => {
  await detectTab();
  await checkAuthStatus();
  bindButtons();
  checkSetupWarning();
});

async function detectTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tab;

  const isPdf = isPdfTab(tab);
  const tabInfo = $('tab-info');
  const icon = $('tab-type-icon');
  const label = $('tab-type-label');

  tabInfo.classList.remove('hidden');
  if (isPdf) {
    icon.textContent = '📄';
    label.textContent = 'PDF detected — will extract text from the file';
  } else {
    icon.textContent = '🌐';
    label.textContent = 'Web page — will extract visible text';
  }
}

function isPdfTab(tab) {
  return (
    tab?.url?.toLowerCase().endsWith('.pdf') ||
    tab?.url?.includes('.pdf?') ||
    tab?.url?.startsWith('chrome-extension://') // PDF viewer
  );
}

async function checkAuthStatus() {
  const result = await sendMessage({ type: 'getAuthStatus' });
  const authStatus = $('auth-status');
  if (result?.signedIn) {
    $('auth-indicator').textContent = '✓ Signed in to Google';
    authStatus.classList.remove('hidden');
  }
}

function checkSetupWarning() {
  // Detect placeholder client ID
  chrome.management.getSelf(info => {
    // Can't easily check manifest from popup; rely on first-time auth failure instead
  });
}

function bindButtons() {
  $('btn-parse').addEventListener('click', handleParse);
  $('btn-select-all').addEventListener('click', () => setAllChecked(true));
  $('btn-deselect-all').addEventListener('click', () => setAllChecked(false));
  $('btn-reparse').addEventListener('click', () => showSection('parse'));
  $('btn-add').addEventListener('click', handleAddToCalendar);
  $('btn-back').addEventListener('click', () => showSection('events'));
  $('btn-signout').addEventListener('click', handleSignOut);

  // Category filters
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeCategory = btn.dataset.category;
      filterEvents();
    });
  });
}

// ---------------------------------------------------------------------------
// Section navigation
// ---------------------------------------------------------------------------
function showSection(name) {
  Object.values(sections).forEach(s => s.classList.add('hidden'));
  sections[name].classList.remove('hidden');
}

// ---------------------------------------------------------------------------
// Parse handler
// ---------------------------------------------------------------------------
async function handleParse() {
  hideErrors();
  showLoading(true);
  $('btn-parse').disabled = true;

  try {
    let text;

    if (isPdfTab(currentTab)) {
      const result = await sendMessage({ type: 'parsePdf', url: currentTab.url });
      if (result?.error) {
        showError(result.error, 'general');
        $('error-pdf').classList.remove('hidden');
        return;
      }
      text = result?.text;
    } else {
      const result = await sendMessage({ type: 'getPageText', tabId: currentTab.id });
      if (result?.error) {
        showError(result.error, 'general');
        return;
      }
      text = result?.text;
    }

    if (!text || text.trim().length < 50) {
      showError('No readable text found on this page. Are you on a syllabus page?', 'general');
      return;
    }

    // Run date parser (loaded via dateParser.js script tag)
    allEvents = parseEvents(text);

    if (allEvents.length === 0) {
      showError(
        'No important academic dates found. Make sure you are viewing a syllabus with dates like "Exam – March 15" or "Assignment due April 2".',
        'general'
      );
      return;
    }

    // Optionally highlight dates on the page
    const rawDates = allEvents.map(e => e.rawDate);
    chrome.tabs.sendMessage(currentTab.id, { type: 'highlightDates', dates: rawDates }).catch(() => {});

    renderEvents();
    showSection('events');
  } catch (err) {
    showError(`Unexpected error: ${err.message}`, 'general');
  } finally {
    showLoading(false);
    $('btn-parse').disabled = false;
  }
}

// ---------------------------------------------------------------------------
// Event rendering
// ---------------------------------------------------------------------------
function renderEvents() {
  const list = $('events-list');
  list.innerHTML = '';

  const count = allEvents.length;
  $('events-count').textContent = `${count} important date${count !== 1 ? 's' : ''} found`;

  for (let i = 0; i < allEvents.length; i++) {
    const evt = allEvents[i];
    const item = buildEventItem(evt, i);
    list.appendChild(item);
  }

  updateAddButton();
  filterEvents();
}

function buildEventItem(evt, index) {
  const div = document.createElement('div');
  div.className = 'event-item';
  div.dataset.category = evt.category;
  div.dataset.index = index;

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = true;
  checkbox.id = `evt-${index}`;
  checkbox.addEventListener('change', updateAddButton);

  const icon = document.createElement('span');
  icon.className = 'event-icon';
  icon.textContent = evt.icon;

  const info = document.createElement('div');
  info.className = 'event-info';

  const title = document.createElement('div');
  title.className = 'event-title';
  title.title = evt.title;
  title.textContent = evt.title;

  const meta = document.createElement('div');
  meta.className = 'event-meta';

  const dateEl = document.createElement('span');
  dateEl.className = 'event-date';
  dateEl.textContent = formatDisplayDate(evt.date);

  const catEl = document.createElement('span');
  catEl.className = 'event-category';
  catEl.textContent = evt.category === 'fieldtrip' ? 'field trip' : evt.category;

  meta.appendChild(dateEl);
  meta.appendChild(catEl);

  const contextToggle = document.createElement('span');
  contextToggle.className = 'event-context-toggle';
  contextToggle.textContent = 'show context';

  const contextEl = document.createElement('div');
  contextEl.className = 'event-context';
  contextEl.textContent = truncate(evt.context, 200);

  contextToggle.addEventListener('click', e => {
    e.stopPropagation();
    const expanded = contextEl.classList.toggle('expanded');
    contextToggle.textContent = expanded ? 'hide context' : 'show context';
  });

  info.appendChild(title);
  info.appendChild(meta);
  info.appendChild(contextToggle);
  info.appendChild(contextEl);

  // Clicking the row toggles checkbox
  div.addEventListener('click', e => {
    if (e.target !== checkbox && e.target !== contextToggle) {
      checkbox.checked = !checkbox.checked;
      updateAddButton();
    }
  });

  div.appendChild(checkbox);
  div.appendChild(icon);
  div.appendChild(info);
  return div;
}

function filterEvents() {
  document.querySelectorAll('.event-item').forEach(item => {
    const cat = item.dataset.category;
    if (activeCategory === 'all' || cat === activeCategory) {
      item.classList.remove('hidden');
    } else {
      item.classList.add('hidden');
    }
  });
}

function setAllChecked(checked) {
  document.querySelectorAll('.event-item:not(.hidden) input[type="checkbox"]').forEach(cb => {
    cb.checked = checked;
  });
  updateAddButton();
}

function updateAddButton() {
  const selected = getSelectedEvents();
  const n = selected.length;
  $('btn-add-label').textContent =
    n === 0
      ? 'Select events above'
      : `Add ${n} Event${n !== 1 ? 's' : ''} to Google Calendar`;
  $('btn-add').disabled = n === 0;
}

function getSelectedEvents() {
  const selected = [];
  document.querySelectorAll('.event-item input[type="checkbox"]:checked').forEach(cb => {
    const index = parseInt(cb.closest('.event-item').dataset.index, 10);
    selected.push(allEvents[index]);
  });
  return selected;
}

// ---------------------------------------------------------------------------
// Add to calendar handler
// ---------------------------------------------------------------------------
async function handleAddToCalendar() {
  const selected = getSelectedEvents();
  if (selected.length === 0) return;

  $('btn-add').disabled = true;
  $('btn-add-label').textContent = 'Adding events…';

  const results = [];

  for (const evt of selected) {
    const result = await sendMessage({
      type: 'addCalendarEvent',
      event: {
        title: evt.title,
        description: `Source context:\n${evt.context}`,
        date: evt.date.toISOString(),
        category: evt.category,
      },
    });
    results.push({ evt, result });
  }

  renderResults(results);
  showSection('results');
  checkAuthStatus(); // Refresh auth indicator
}

// ---------------------------------------------------------------------------
// Results rendering
// ---------------------------------------------------------------------------
function renderResults(results) {
  const successes = results.filter(r => r.result?.success).length;
  const failures = results.length - successes;

  let summary = `${successes} event${successes !== 1 ? 's' : ''} added successfully`;
  if (failures > 0) summary += `, ${failures} failed`;
  $('results-summary').textContent = summary;

  const list = $('results-list');
  list.innerHTML = '';

  for (const { evt, result } of results) {
    const item = document.createElement('div');
    item.className = 'result-item';

    const statusEl = document.createElement('span');
    statusEl.className = 'result-status';
    statusEl.textContent = result?.success ? '✅' : '❌';

    const titleEl = document.createElement('span');
    titleEl.className = 'result-title';
    titleEl.textContent = truncate(evt.title, 40);

    item.appendChild(statusEl);
    item.appendChild(titleEl);

    if (result?.success && result?.link) {
      const link = document.createElement('a');
      link.className = 'result-link';
      link.href = result.link;
      link.target = '_blank';
      link.textContent = 'View ↗';
      item.appendChild(link);
    } else if (result?.error) {
      const errEl = document.createElement('span');
      errEl.className = 'result-error';
      errEl.title = result.error;
      // Detect setup error
      if (result.error.includes('client_id') || result.error.includes('OAuth') || result.error.includes('invalid_client')) {
        $('error-setup').classList.remove('hidden');
      }
      errEl.textContent = truncate(result.error, 40);
      item.appendChild(errEl);
    }

    list.appendChild(item);
  }
}

// ---------------------------------------------------------------------------
// Sign out
// ---------------------------------------------------------------------------
async function handleSignOut() {
  await sendMessage({ type: 'signOut' });
  $('auth-status').classList.add('hidden');
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function showLoading(show) {
  $('loading').classList.toggle('hidden', !show);
  $('btn-parse').classList.toggle('hidden', show);
}

function showError(msg, type = 'general') {
  const el = $(`error-${type}`);
  if (el) {
    el.textContent = msg;
    el.classList.remove('hidden');
  }
}

function hideErrors() {
  ['error-general', 'error-pdf', 'error-setup'].forEach(id => {
    const el = $(id);
    if (el) {
      el.classList.add('hidden');
      el.textContent = '';
    }
  });
}

function formatDisplayDate(date) {
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function truncate(str, max) {
  if (!str) return '';
  return str.length > max ? str.slice(0, max - 1) + '…' : str;
}

function sendMessage(msg) {
  return new Promise(resolve => {
    chrome.runtime.sendMessage(msg, response => {
      if (chrome.runtime.lastError) {
        resolve({ error: chrome.runtime.lastError.message });
      } else {
        resolve(response);
      }
    });
  });
}
