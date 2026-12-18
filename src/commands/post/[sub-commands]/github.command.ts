import { env } from "@/config/env";
import { sendLinkCard } from "@/utils/link-card";

export const execute = sendLinkCard({
  title: "Nowly on GitHub",
  description: "Nowly is open source. Follow the project, or contribute your own presences.",
  links: [
    { label: "Nowly", url: "https://github.com/nowly-presence/nowly", emoji: "⭐" },
    { label: "Presences", url: "https://github.com/nowly-presence/presences", emoji: "🧩" },
  ],
});
