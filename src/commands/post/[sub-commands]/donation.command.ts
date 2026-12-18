import { sendLinkCard } from "@/utils/link-card";

export const execute = sendLinkCard({
  title: "Support Nowly",
  description: "Nowly is free to use. If you enjoy it, you can help keep the project alive with a donation.",
  links: [
    { label: "Ko-fi", url: "https://ko-fi.com/nowly", emoji: "<:kofi:1583289056459104446>" },
    { label: "GitHub Sponsors", url: "https://github.com/sponsors/nowly-presence", emoji: "<:sponsors:1583289035781177396>" },
  ],
});
