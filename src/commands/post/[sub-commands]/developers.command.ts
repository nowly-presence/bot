import { env } from "@/config/env";
import { sendLinkCard } from "@/utils/link-card";

export const execute = sendLinkCard({
  title: "For developers",
  description: "Build and test presences with the Nowly CLI and SDK.",
  links: [
    { label: "CLI", url: "https://github.com/nowly-presence/cli", emoji: "⌨️" },
    { label: "SDK", url: "https://github.com/nowly-presence/sdk", emoji: "🛠️" },
  ],
});
