import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TABLE = process.env.CONVERSATIONS_TABLE!;

export interface Message {
  role: "user" | "assistant";
  content: string;
}

export interface Conversation {
  threadTs: string;
  channelId: string;
  prContext: string;
  messages: Message[];
  updatedAt: number;
}

export async function getConversation(channelId: string, threadTs: string): Promise<Conversation | null> {
  const res = await client.send(new GetCommand({
    TableName: TABLE,
    Key: { threadTs, channelId },
  }));
  return (res.Item as Conversation) ?? null;
}

export async function saveConversation(conv: Conversation): Promise<void> {
  await client.send(new PutCommand({
    TableName: TABLE,
    Item: { ...conv, updatedAt: Date.now(), ttl: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30 },
  }));
}
