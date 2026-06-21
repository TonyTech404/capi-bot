import { getSecret } from "./ssm";

const BASE = "https://api.github.com";

async function headers() {
  const token = await getSecret("/capi-bot/github-token");
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

export interface PrSummary {
  number: number;
  title: string;
  body: string;
  author: string;
  repo: string;
  baseBranch: string;
  headBranch: string;
  url: string;
  filesChanged: { filename: string; additions: number; deletions: number; patch?: string }[];
  commits: { message: string; author: string }[];
}

export async function getPrDetails(owner: string, repo: string, prNumber: number): Promise<PrSummary> {
  const h = await headers();

  const [prRes, filesRes, commitsRes] = await Promise.all([
    fetch(`${BASE}/repos/${owner}/${repo}/pulls/${prNumber}`, { headers: h }),
    fetch(`${BASE}/repos/${owner}/${repo}/pulls/${prNumber}/files`, { headers: h }),
    fetch(`${BASE}/repos/${owner}/${repo}/pulls/${prNumber}/commits`, { headers: h }),
  ]);

  const [pr, files, commits] = await Promise.all([prRes.json(), filesRes.json(), commitsRes.json()]) as [any, any[], any[]];

  return {
    number: pr.number,
    title: pr.title,
    body: pr.body ?? "",
    author: pr.user.login,
    repo: `${owner}/${repo}`,
    baseBranch: pr.base.ref,
    headBranch: pr.head.ref,
    url: pr.html_url,
    filesChanged: files.slice(0, 20).map((f: any) => ({
      filename: f.filename,
      additions: f.additions,
      deletions: f.deletions,
      patch: f.patch?.slice(0, 500),
    })),
    commits: commits.map((c: any) => ({
      message: c.commit.message.split("\n")[0],
      author: c.commit.author.name,
    })),
  };
}
