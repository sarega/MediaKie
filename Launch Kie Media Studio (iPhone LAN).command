#!/bin/zsh
set -e

cd "$(dirname "$0")"

if ! command -v npm >/dev/null 2>&1; then
  echo "npm was not found. Please install Node.js first."
  echo "Download: https://nodejs.org/"
  read -k 1 "?Press any key to close..."
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  npm install
fi

# Listen only on the Mac's private LAN address, not every interface.
LAN_INTERFACE="$(/sbin/route -n get -inet default 2>/dev/null | /usr/bin/awk '/interface:/ {print $2; exit}')"
LAN_IP=""
if [[ "$LAN_INTERFACE" == en<-> ]]; then
  LAN_IP="$(/usr/sbin/ipconfig getifaddr "$LAN_INTERFACE" 2>/dev/null || true)"
fi
if ! /usr/bin/awk -F. 'NF == 4 && ($1 == 10 || ($1 == 192 && $2 == 168) || ($1 == 172 && $2 >= 16 && $2 <= 31)) { ok = 1 } END { exit !ok }' <<< "$LAN_IP"; then
  echo "No private IPv4 address found on the active Wi-Fi/Ethernet connection."
  echo "Connect to a trusted LAN. If a VPN is the default route, disconnect it first."
  read -k 1 "?Press any key to close..."
  exit 1
fi

PORT="${PORT:-3000}"
while lsof -iTCP:"$PORT" -sTCP:LISTEN -t >/dev/null 2>&1; do
  PORT=$((PORT + 1))
done

URL="http://$LAN_IP:$PORT"

echo "Starting Media Studio..."
echo "Open on iPhone (same trusted Wi-Fi): $URL"
echo "Visible to other devices on this LAN until you stop the server."
echo
echo "Keep this Terminal window open while using the app."
echo "Press Control-C here to stop the server."
echo

(
  for attempt in {1..40}; do
    if /usr/bin/curl --noproxy '*' -fsS --max-time 1 -o /dev/null "$URL" 2>/dev/null; then
      open "$URL" >/dev/null 2>&1 || true
      break
    fi
    /bin/sleep 1
  done
) &

HOST="$LAN_IP" PORT="$PORT" npm run dev
