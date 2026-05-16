#!/usr/bin/env bash
set -e

echo ""
echo "============================="
echo "  easyTime — Install"
echo "============================="
echo ""

# ── Check for Node.js ≥ 18 ────────────────────────────────────────────────────

need_node=false

if command -v node &>/dev/null; then
  node_version=$(node -e "process.exit(parseInt(process.versions.node.split('.')[0]))" 2>/dev/null; echo $?)
  major=$(node -e "console.log(parseInt(process.versions.node.split('.')[0]))")
  if [ "$major" -lt 18 ]; then
    echo "⚠  Node.js $major found, but version 18 or newer is required."
    need_node=true
  else
    echo "✓  Node.js $major detected."
  fi
else
  echo "✗  Node.js not found."
  need_node=true
fi

# ── Install Node.js via nvm if needed ─────────────────────────────────────────

if [ "$need_node" = true ]; then
  echo ""
  echo "Installing Node.js via nvm (Node Version Manager)..."
  echo ""

  # Download and run the nvm install script
  curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh | bash

  # Load nvm into this shell session
  export NVM_DIR="$HOME/.nvm"
  # shellcheck disable=SC1091
  [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

  nvm install --lts
  nvm use --lts
  echo ""
  echo "✓  Node.js $(node -v) installed."
fi

# ── Install npm dependencies ───────────────────────────────────────────────────

echo ""
echo "Installing dependencies..."
npm install
echo ""
echo "✓  Done."
echo ""
echo "============================="
echo "  Run ./launch_mac_linux.sh to start easyTime"
echo "============================="
echo ""
