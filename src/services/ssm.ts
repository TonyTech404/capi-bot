import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";

const client = new SSMClient({});
const cache = new Map<string, string>();

export async function getSecret(name: string): Promise<string> {
  if (cache.has(name)) return cache.get(name)!;
  const res = await client.send(new GetParameterCommand({ Name: name, WithDecryption: true }));
  const value = res.Parameter?.Value;
  if (!value) throw new Error(`SSM parameter not found: ${name}`);
  cache.set(name, value);
  return value;
}
