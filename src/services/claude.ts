import Anthropic from "@anthropic-ai/sdk";
import { getSecret } from "./ssm";
import type { PrSummary } from "./github";
import type { Message } from "./dynamodb";

let _client: Anthropic | null = null;

async function getClient(): Promise<Anthropic> {
  if (_client) return _client;
  const apiKey = await getSecret("/capi-bot/anthropic-api-key");
  _client = new Anthropic({ apiKey });
  return _client;
}

const SYSTEM_PROMPT = `You are Capi, an AI assistant for the Essential Estates development team at Summerall Law. You monitor GitHub pull requests and help the team understand what changed and why.

You are named after Captain "Capi" Schnuggles, the beloved Cavalier King Charles Spaniel who is the Official Office Greeter at Summerall Law.

Keep your responses concise and friendly. When summarizing PRs:
- Lead with the "so what" — what does this change mean for users or the system
- List the key files/areas changed
- Flag anything that looks like it could affect existing behavior
- Use plain English, not jargon

When answering follow-up questions, use the PR context you were given. If you don't know, say so.`;

export async function summarizePr(pr: PrSummary): Promise<string> {
  const client = await getClient();

  const prContext = `
PR #${pr.number}: "${pr.title}"
Repo: ${pr.repo}
Author: @${pr.author}
Merged into: ${pr.baseBranch}
From branch: ${pr.headBranch}

Description:
${pr.body || "(no description provided)"}

Commits (${pr.commits.length}):
${pr.commits.map(c => `- ${c.message} (${c.author})`).join("\n")}

Files changed (${pr.filesChanged.length}):
${pr.filesChanged.map(f => `- ${f.filename} (+${f.additions} -${f.deletions})`).join("\n")}

Diffs (excerpts):
${pr.filesChanged.filter(f => f.patch).map(f => `### ${f.filename}\n${f.patch}`).join("\n\n")}
`.trim();

  const res = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 600,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: `Please summarize this merged PR for the team:\n\n${prContext}` }],
  });

  return (res.content[0] as any).text;
}

export async function chat(
  prContext: string,
  history: Message[],
  userMessage: string,
): Promise<string> {
  const client = await getClient();

  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: `Here is the PR context for this thread:\n\n${prContext}` },
    { role: "assistant", content: "Got it! I have the PR context. What would you like to know?" },
    ...history.map(m => ({ role: m.role, content: m.content } as Anthropic.MessageParam)),
    { role: "user", content: userMessage },
  ];

  const res = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 400,
    system: SYSTEM_PROMPT,
    messages,
  });

  return (res.content[0] as any).text;
}
