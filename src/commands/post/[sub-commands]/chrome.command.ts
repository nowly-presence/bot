import { env } from "@/config/env";
import { sendLinkCard } from "@/utils/link-card";

export const execute = sendLinkCard({
  title: "Chrome Web Store",
  description: "Get the Nowly extension for Chrome, Chromium and every Chromium-based browser (Edge, Brave, Opera, Vivaldi...) and share what you do on Discord in real time.",
  thumbnail: "https://upload.wikimedia.org/wikipedia/commons/thumb/0/0c/Google_Chrome_Web_Store_icon_2022.svg/500px-Google_Chrome_Web_Store_icon_2022.svg.png",
  links: [{ label: "Access store", url: "https://chromewebstore.google.com/detail/nowly/kmnlnfldimgneaopdihplkebobckcjpf", emoji: "<:chromestore:1583289424823844895>" }],
});
