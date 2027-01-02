import {
  renderLaunchdService,
  renderSystemdService,
  xmlEscape,
  type ServicePaths,
  type ServicePlatform,
} from "./service-definitions";

// /dev/null is intentional: pre-migration releases require a file argument.
// The manager loads the real environment once, using its existing semantics.
const SERVICE_RUN_ARGUMENTS = "service run /dev/null";

export interface ServiceStart {
  startMode: "service-run" | "bare" | "custom" | "missing";
  startCommand?: string;
  migrationHint?: string;
}

function unescapeXml(value: string): string {
  return value
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

/** Recognize whole templates, not just the marker: a hand edit is user-owned. */
export function unchangedServiceDefinition(
  contents: string,
  platform: ServicePlatform,
  paths: ServicePaths,
): boolean {
  if (platform === "systemd") {
    const command = /^ExecStart=(.+)$/m.exec(contents)?.[1];
    if (
      !command ||
      !/^(?:[^\s"']+|"(?:\\.|[^"\\])+")(?: service run \/dev\/null)?$/.test(
        command,
      )
    )
      return false;
    return contents === renderSystemdService("unused", paths.config, command);
  }
  if (platform === "launchd") {
    const argumentsXml =
      /<key>ProgramArguments<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(
        contents,
      )?.[1] ?? "";
    const args = [...argumentsXml.matchAll(/<string>([^<]*)<\/string>/g)].map(
      (match) => unescapeXml(match[1]!),
    );
    if (args.length !== 6) return false;
    const current = renderLaunchdService(args[5]!, paths);
    return (
      contents === current ||
      contents === current.replace(` service run /dev/null`, "")
    );
  }
  return false;
}

/** Read-only diagnostics for generated and personal definitions alike. */
export function serviceStart(
  contents: string | undefined,
  platform: ServicePlatform,
): ServiceStart {
  if (contents === undefined) return { startMode: "missing" };
  const command =
    platform === "systemd"
      ? /^ExecStart=(.+)$/m.exec(contents)?.[1]
      : platform === "launchd"
        ? unescapeXml(
            /<string>([^<]*exec [^<]*)<\/string>/.exec(contents)?.[1] ?? "",
          )
        : /^\$action = (.+)$/m.exec(contents)?.[1];
  if (!command) return { startMode: "custom" };
  const explicit = /(?:^|[\s"'])service run(?:\s|$)/.test(command);
  const bare =
    platform === "systemd"
      ? /(?:^|[/\\])herdr-world(?:\.exe)?"?$/.test(command)
      : platform === "launchd" &&
        /exec "(?:\$2|[^"\n]*\/herdr-world)"$/.test(command);
  return {
    startMode: explicit ? "service-run" : bare ? "bare" : "custom",
    startCommand: command,
    ...(!explicit
      ? {
          migrationHint:
            platform === "systemd"
              ? `Change the start line to: ExecStart=${command} ${SERVICE_RUN_ARGUMENTS}`
              : platform === "launchd"
                ? `Change the shell line to: ${xmlEscape(command.replace(/;?$/, "") + " " + SERVICE_RUN_ARGUMENTS)}`
                : "Change the task arguments to service run followed by the environment file path.",
        }
      : {}),
  };
}
