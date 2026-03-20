/**
 * content.js — Content Script
 * Injected into all pages. Responds to text-extraction requests from the popup.
 * The actual extraction is handled by background.js via chrome.scripting.executeScript,
 * so this file primarily serves as a lightweight bridge for future enhancements
 * (e.g., highlighting detected dates on the page).
 */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'ping') {
    // Let popup know the content script is alive on this tab
    sendResponse({ alive: true });
    return true;
  }

  if (message.type === 'highlightDates') {
    highlightDatesOnPage(message.dates);
    sendResponse({ done: true });
    return true;
  }
});

/**
 * Optionally highlight extracted date strings on the page for visual feedback.
 * @param {string[]} rawDates - Array of raw date strings found by the parser
 */
function highlightDatesOnPage(rawDates) {
  if (!rawDates || rawDates.length === 0) return;

  const style = document.createElement('style');
  style.id = 'syllabus-sync-highlight-style';
  style.textContent = `
    .syllabus-sync-highlight {
      background: #fff3cd;
      border-bottom: 2px solid #f0a500;
      border-radius: 2px;
      padding: 0 1px;
    }
  `;
  if (!document.getElementById('syllabus-sync-highlight-style')) {
    document.head.appendChild(style);
  }

  // Simple text node walking highlight
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodesToProcess = [];
  let node;
  while ((node = walker.nextNode())) {
    nodesToProcess.push(node);
  }

  for (const textNode of nodesToProcess) {
    const text = textNode.textContent;
    for (const rawDate of rawDates) {
      if (text.includes(rawDate)) {
        const span = document.createElement('span');
        span.innerHTML = text.replace(
          new RegExp(escapeRegex(rawDate), 'g'),
          `<mark class="syllabus-sync-highlight">${rawDate}</mark>`
        );
        textNode.parentNode.replaceChild(span, textNode);
        break;
      }
    }
  }
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
