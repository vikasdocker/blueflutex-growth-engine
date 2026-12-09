import { decryptString } from "./crypto";
import type { AppEnv } from "../types";

type RepoInfo = { owner: string; repo: string; branch: string; pathPrefix: string };

export function parseGithubRepo(url: string): { owner: string; repo: string } | null {
  try {
    const u = new URL(url);
    if (u.hostname !== "github.com") return null;
    const parts = u.pathname.replace(/\.git$/, "").split("/").filter(Boolean);
    if (parts.length < 2) return null;
    return { owner: parts[0], repo: parts[1] };
  } catch { return null; }
}

export async function getGithubToken(env: AppEnv["Bindings"], websiteId: string): Promise<string | null> {
  // Prefer explicit secret env (not stored in D1)
  const envAny = env as any;
  if (envAny.GITHUB_TOKEN) return String(envAny.GITHUB_TOKEN);
  const row = await env.DB.prepare("SELECT config_encrypted FROM integrations WHERE website_id=? AND provider='github'").bind(websiteId).first<any>();
  if (!row?.config_encrypted) return null;
  try {
    const cfg = JSON.parse(row.config_encrypted);
    if (cfg.encrypted_token) {
      const token = await decryptString(env.SESSION_SECRET, cfg.encrypted_token);
      return token || null;
    }
    // legacy/plain config not supported for secrets
    return null;
  } catch { return null; }
}

export async function publishMarkdownToGithub(params: { token: string; owner: string; repo: string; branch: string; path: string; content: string; message: string; }) {
  const { token, owner, repo, branch, path, content, message } = params;
  const api = "https://api.github.com/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(repo) + "/contents/" + path.split("/").map(encodeURIComponent).join("/");
  const headers: Record<string,string> = {
    "Authorization": "Bearer " + token,
    "Accept": "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "BlueFluteX-Growth-Engine"
  };
  // Check existing file for sha
  let sha: string | undefined;
  const getRes = await fetch(api + "?ref=" + encodeURIComponent(branch), { headers });
  if (getRes.status === 200) {
    const existing = await getRes.json<any>();
    sha = existing?.sha;
  } else if (getRes.status !== 404) {
    const t = await getRes.text();
    throw new Error("GitHub read failed (" + getRes.status + "): " + t.slice(0, 300));
  }
  const body = {
    message,
    content: btoa(unescape(encodeURIComponent(content))),
    branch,
    ...(sha ? { sha } : {}),
  };
  const putRes = await fetch(api, { method: "PUT", headers, body: JSON.stringify(body) });
  const data = await putRes.json<any>().catch(() => ({}));
  if (!putRes.ok) {
    throw new Error("GitHub publish failed (" + putRes.status + "): " + String(data?.message || JSON.stringify(data)).slice(0, 300));
  }
  return {
    path,
    branch,
    commit_sha: data?.commit?.sha || null,
    html_url: data?.content?.html_url || null,
  };
}
