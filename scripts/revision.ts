import { execFileSync } from "node:child_process"
import type { Plugin } from "vite"

type Environment = Readonly<Record<string, string | undefined>>

export function revision(env: Environment, read = () => execFileSync("git", ["rev-parse", "--verify", "HEAD"], {
  encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]
})) {
  // Workers Builds, Pages and Actions sometimes ship a checkout without .git.
  const short = (value?: string) => {
    const hash = value?.trim()
    return hash && /^[a-f0-9]{7,64}$/i.test(hash) ? hash.slice(0, 7).toLowerCase() : undefined
  }
  const supplied = short(env.WORKERS_CI_COMMIT_SHA) ?? short(env.CF_PAGES_COMMIT_SHA) ?? short(env.GITHUB_SHA)
  if (supplied) return supplied
  try {
    return short(read()) ?? "local"
  } catch {
    return "local"
  }
}

/** Resolve on each dev page load. Installed builds retain the version of their cached page. */
export function revisionInPage(): Plugin {
  return {
    name: "sparedut-revision",
    apply: "serve",
    transformIndexHtml: html => html.includes("<!--revision-->") ? html.replace("<!--revision-->", revision(process.env)) : html
  }
}
