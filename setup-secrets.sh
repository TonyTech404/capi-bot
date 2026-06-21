#!/usr/bin/env bash
# Stores all Capi bot secrets in AWS SSM Parameter Store (encrypted)
# Run this once before deploying.

set -e

echo "=== Capi Bot — Secret Setup ==="
echo "Each value is stored encrypted in SSM Parameter Store."
echo ""

store() {
  local name=$1
  local prompt=$2
  read -rsp "$prompt: " value
  echo ""
  aws ssm put-parameter \
    --name "/capi-bot/$name" \
    --value "$value" \
    --type SecureString \
    --overwrite \
    --no-cli-pager
  echo "  ✓ /capi-bot/$name saved"
}

store "github-token"          "GitHub Personal Access Token (needs repo read access to summerall-law)"
store "github-webhook-secret" "GitHub Webhook Secret (make up a random string, e.g. openssl rand -hex 20)"
store "anthropic-api-key"     "Anthropic API Key (from console.anthropic.com)"
store "slack-bot-token"       "Slack Bot Token (starts with xoxb-)"
store "slack-channel-id"      "Slack Channel ID to post summaries (right-click channel → Copy channel ID)"

echo ""
echo "All secrets stored. Run 'npm run deploy' to deploy Capi."
