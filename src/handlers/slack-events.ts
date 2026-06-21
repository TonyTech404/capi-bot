import type { APIGatewayProxyHandler } from "aws-lambda";
import { WebClient } from "@slack/web-api";
import { getSecret } from "../services/ssm";
import { getConversation, saveConversation } from "../services/dynamodb";
import { chat } from "../services/claude";

// Slack sends duplicate events — track processed event IDs to dedupe
const processedEvents = new Set<string>();

export const handler: APIGatewayProxyHandler = async (event) => {
  const body = JSON.parse(event.body ?? "{}");

  // Slack URL verification handshake
  if (body.type === "url_verification") {
    return { statusCode: 200, body: JSON.stringify({ challenge: body.challenge }) };
  }

  // Acknowledge immediately — Slack requires a 200 within 3 seconds
  // Heavy work happens after we return (Lambda continues executing until done)
  const slackEvent = body.event;
  if (!slackEvent) return { statusCode: 200, body: "ok" };

  // Only respond to messages in threads that mention @capi or are app_mention
  const isAppMention = slackEvent.type === "app_mention";
  const isThreadReply = slackEvent.type === "message" && slackEvent.thread_ts && !slackEvent.bot_id;

  if (!isAppMention && !isThreadReply) {
    return { statusCode: 200, body: "ok" };
  }

  // Dedupe
  const eventId = body.event_id;
  if (eventId && processedEvents.has(eventId)) {
    return { statusCode: 200, body: "ok" };
  }
  if (eventId) processedEvents.add(eventId);

  const channelId: string = slackEvent.channel;
  const threadTs: string = slackEvent.thread_ts ?? slackEvent.ts;
  const userMessage: string = slackEvent.text?.replace(/<@[A-Z0-9]+>/g, "").trim() ?? "";

  if (!userMessage) return { statusCode: 200, body: "ok" };

  const [slackToken, conv] = await Promise.all([
    getSecret("/capi-bot/slack-bot-token"),
    getConversation(channelId, threadTs),
  ]);

  // Only respond in threads that Capi started (i.e., have PR context stored)
  if (!conv?.prContext) {
    return { statusCode: 200, body: "ok" };
  }

  const slack = new WebClient(slackToken);

  // Show typing indicator
  await slack.reactions.add({ channel: channelId, timestamp: slackEvent.ts, name: "thinking_face" });

  const reply = await chat(conv.prContext, conv.messages, userMessage);

  // Save updated conversation
  await saveConversation({
    ...conv,
    messages: [
      ...conv.messages,
      { role: "user", content: userMessage },
      { role: "assistant", content: reply },
    ],
  });

  await Promise.all([
    slack.chat.postMessage({
      channel: channelId,
      thread_ts: threadTs,
      text: reply,
    }),
    slack.reactions.remove({ channel: channelId, timestamp: slackEvent.ts, name: "thinking_face" }),
  ]);

  return { statusCode: 200, body: "ok" };
};
