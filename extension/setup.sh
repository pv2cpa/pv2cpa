#!/usr/bin/env bash
# setup.sh — Download PDF.js library files required by the extension
# Run this once before loading the extension in Chrome.

set -e

PDFJS_VERSION="4.9.155"
LIB_DIR="$(dirname "$0")/lib"

echo "📦 Downloading PDF.js v${PDFJS_VERSION}..."
mkdir -p "$LIB_DIR"

BASE_URL="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}"

curl -fsSL "${BASE_URL}/pdf.min.js" -o "${LIB_DIR}/pdf.min.js"
echo "  ✓ pdf.min.js"

curl -fsSL "${BASE_URL}/pdf.worker.min.js" -o "${LIB_DIR}/pdf.worker.min.js"
echo "  ✓ pdf.worker.min.js"

echo ""
echo "✅ PDF.js setup complete!"
echo ""
echo "Next step: Add your Google Client ID to extension/manifest.json"
echo "See README.md for full setup instructions."
