#!/usr/bin/env bash
set -Eeuo pipefail

# ZORE local inference node bootstrap.
# Run on a fresh Ubuntu 22.04/24.04 ARM64 or AMD64 VM.
# Ollama listens on loopback only; do not expose TCP/11434 publicly.

MODEL="${ZORE_OLLAMA_MODEL:-qwen2.5:1.5b}"
OLLAMA_HOST="127.0.0.1:11434"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run as root (for example: sudo bash bootstrap-ollama.sh)." >&2
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y curl ca-certificates
fi

if ! id ollama >/dev/null 2>&1; then
  curl -fsSL https://ollama.com/install.sh | sh
else
  echo "Ollama user already exists; checking installation."
  command -v ollama >/dev/null 2>&1 || curl -fsSL https://ollama.com/install.sh | sh
fi

install -d -m 0755 /etc/systemd/system/ollama.service.d
cat >/etc/systemd/system/ollama.service.d/zore.conf <<'EOF'
[Service]
Environment="OLLAMA_HOST=127.0.0.1:11434"
Environment="OLLAMA_KEEP_ALIVE=5m"
EOF

systemctl daemon-reload
systemctl enable --now ollama
systemctl restart ollama

for attempt in $(seq 1 30); do
  if curl -fsS "http://${OLLAMA_HOST}/api/version" >/dev/null; then
    break
  fi
  sleep 2
done

if ! curl -fsS "http://${OLLAMA_HOST}/api/version" >/dev/null; then
  echo "Ollama did not become healthy. Check: journalctl -u ollama -n 100" >&2
  exit 1
fi

echo "Pulling model: ${MODEL}"
ollama pull "${MODEL}"

echo
echo "Ollama is ready on loopback only: ${OLLAMA_HOST}"
echo "Model installed: ${MODEL}"
echo "SECURITY: do not open port 11434 in the cloud firewall/security list."
echo "A separate authenticated HTTPS gateway is required before ZORE can connect."
