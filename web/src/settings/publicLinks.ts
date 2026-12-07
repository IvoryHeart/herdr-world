/** World's public links, opened in a new tab without referrer or opener. */
export const REPOSITORY = "https://github.com/IvoryHeart/herdr-world";
/** The community Discord; its invite never expires. */
export const DISCORD_INVITE = "https://discord.gg/7E82afgBTQ";

export function openLink(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}
