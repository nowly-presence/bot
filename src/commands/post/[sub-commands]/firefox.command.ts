import { env } from "@/config/env";
import { sendLinkCard } from "@/utils/link-card";

export const execute = sendLinkCard({
  title: "Firefox Add-on Store",
  description: "Get the Nowly extension for Firefox and share what you do on Discord in real time.",
  thumbnail: "https://assets1.kolide.com/assets/inventory/device_properties/icons/firefox-addons-484ee78e.png",
  links: [{ label: "Access store", url: "https://addons.mozilla.org/en-US/firefox/addon/nowly-presence/", emoji: "<:firefoxaddons:1583289539932323921>" }],
});
