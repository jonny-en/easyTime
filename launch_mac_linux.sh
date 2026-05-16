#!/usr/bin/env bash
set -e

echo ""
echo "============================="
echo "  easyTime — Starting..."
echo "============================="
echo ""

# Load nvm if node isn't directly on PATH (covers nvm-installed Node)
if ! command -v node &>/dev/null; then
  export NVM_DIR="$HOME/.nvm"
  # shellcheck disable=SC1091
  [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
fi

if ! command -v node &>/dev/null; then
  echo "ERROR: Node.js not found. Please run install_mac_linux.sh first."
  exit 1
fi

PORT="${PORT:-3000}"
URL="http://localhost:$PORT"

# Start the server in the background, capturing its PID
PORT=$PORT node server.js &
SERVER_PID=$!

# Wait for the server to be ready
printf "Waiting for server"
for i in $(seq 1 20); do
  sleep 0.25
  if curl -s "$URL/api/projects" &>/dev/null; then
    break
  fi
  printf "."
done
echo ""

# Open browser
OS="$(uname -s)"
if [ "$OS" = "Darwin" ]; then
  open "$URL"
elif command -v xdg-open &>/dev/null; then
  xdg-open "$URL"
else
  echo "Open your browser at: $URL"
fi

echo ""
echo "  easyTime is running at $URL"
echo "  Press Ctrl+C to stop."
echo ""

# Keep script alive; killing it kills the server
trap "kill $SERVER_PID 2>/dev/null; echo ''; echo 'easyTime stopped.'" EXIT
wait $SERVER_PID
