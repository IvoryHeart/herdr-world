const providers = [
  {
    host: "GH_HOST",
    fallback: "github.com",
    tokens: [
      "GH_TOKEN",
      "GITHUB_TOKEN",
      "GH_ENTERPRISE_TOKEN",
      "GITHUB_ENTERPRISE_TOKEN",
    ],
  },
  {
    host: "GITLAB_HOST",
    fallback: "gitlab.com",
    tokens: ["GITLAB_TOKEN", "GITLAB_ACCESS_TOKEN", "OAUTH_TOKEN"],
  },
];

export function forgeEnvironment(
  host?: string,
  source: NodeJS.ProcessEnv = process.env,
) {
  const env = { ...source };
  for (const provider of providers) {
    if (
      host &&
      host === (source[provider.host] || provider.fallback).toLowerCase()
    )
      continue;
    for (const key of Object.keys(env))
      if (provider.tokens.includes(key.toUpperCase())) delete env[key];
  }
  return env;
}

/** The remote shell, not the World service, owns these variables. */
export function forgeGuard(
  host: string | undefined,
  quote: (value: string) => string,
) {
  return providers
    .map((p) => {
      const clear = "unset " + p.tokens.join(" ") + ";";
      return host
        ? `if [ "\${${p.host}:-${p.fallback}}" != ${quote(host)} ]; then ${clear} fi;`
        : clear;
    })
    .join(" ");
}
