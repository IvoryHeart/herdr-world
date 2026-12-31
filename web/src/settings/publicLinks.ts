/** World's public links, opened in a new tab without referrer or opener. */
export const REPOSITORY = "https://github.com/IvoryHeart/herdr-world";
/** The community Discord; its invite never expires. */
export const DISCORD_INVITE = "https://discord.gg/7E82afgBTQ";

export function openLink(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}
/**
 * "Using World? Tell us": the Show and tell discussions, where the pinned
 * "Using World? Tell us" discussion sits on top. The README, the "Share your
 * setup" issue template and the release template link the same page.
 */
export const TELL_US_URL =
  "https://github.com/IvoryHeart/herdr-world/discussions/categories/show-and-tell";
