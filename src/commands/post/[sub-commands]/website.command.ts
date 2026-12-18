import { env } from "@/config/env";
import { sendLinkCard } from "@/utils/link-card";

export const execute = sendLinkCard({
  title: "Nowly website",
  description: "Discover Nowly and browse the library of presences.",
  links: [
    { label: "Website", url: env.NOWLY_APP_BASE_URL, emoji: "🌍" },
    { label: "Library", url: `${env.NOWLY_APP_BASE_URL}/presences`, emoji: "📚" },
  ],
});
