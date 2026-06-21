import type { APIGatewayProxyHandler } from "aws-lambda";
import crypto from "crypto";
import { getPrDetails } from "../services/github";
import { summarizePr } from "../services/claude";
import { getSecret } from "../services/ssm";
import { WebClient } from "@slack/web-api";

const WATCHED_REPOS = [
  "summerall-law/essential-estates-backend",
  "summerall-law/essential-estates-frontend",
];

const NOTIFY_BRANCHES = ["development", "main", "master", "production"];

async function verifySignature(body: string, signature: string): Promise<boolean> {
  const secret = await getSecret("/capi-bot/github-webhook-secret");
  const expected = `sha256=${crypto.createHmac("sha256", secret).update(body).digest("hex")}`;
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

export const handler: APIGatewayProxyHandler = async (event) => {
  const signature = event.headers["x-hub-signature-256"] ?? "";
  const body = event.body ?? "";

  if (!await verifySignature(body, signature)) {
    return { statusCode: 401, body: "Unauthorized" };
  }

  const githubEvent = event.headers["x-github-event"];
  if (githubEvent !== "pull_request") {
    return { statusCode: 200, body: "ok" };
  }

  const payload = JSON.parse(body);
  if (payload.action !== "closed" || !payload.pull_request?.merged) {
    return { statusCode: 200, body: "ok" };
  }

  const repoFullName: string = payload.repository.full_name;
  const baseBranch: string = payload.pull_request.base.ref;

  if (!WATCHED_REPOS.includes(repoFullName) || !NOTIFY_BRANCHES.includes(baseBranch)) {
    return { statusCode: 200, body: "ok" };
  }

  const [owner, repo] = repoFullName.split("/");
  const prNumber: number = payload.pull_request.number;

  const [pr, slackToken, channelId] = await Promise.all([
    getPrDetails(owner, repo, prNumber),
    getSecret("/capi-bot/slack-bot-token"),
    getSecret("/capi-bot/slack-channel-id"),
  ]);

  const summary = await summarizePr(pr);
  const slack = new WebClient(slackToken);

  const repoLabel = repo === "essential-estates-backend" ? "Backend" : "Frontend";
  const branchEmoji = baseBranch === "main" || baseBranch === "production" ? "🚀" : "🔀";

  const res = await slack.chat.postMessage({
    channel: channelId,
    text: `${branchEmoji} PR #${pr.number} merged into *${baseBranch}* (${repoLabel})`,
    blocks: [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `${branchEmoji} *PR #${pr.number} merged → \`${baseBranch}\`* (${repoLabel})\n*<${pr.url}|${pr.title}>* by @${pr.author}`,
        },
      },
      {
        type: "section",
        text: { type: "mrkdwn", text: summary },
      },
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: `${pr.filesChanged.length} files changed · ${pr.commits.length} commits · <${pr.url}|View PR>`,
          },
        ],
      },
      {
        type: "section",
        text: { type: "mrkdwn", text: "_💬 Reply in this thread to ask Capi anything about this PR_" },
      },
    ],
  });

  console.log("Posted Slack message, ts:", res.ts);
  return { statusCode: 200, body: "ok" };
};
