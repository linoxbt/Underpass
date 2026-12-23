import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig, type DefaultTheme } from "vitepress";

/** The app is served at the site root and these docs under /docs, from one Netlify site. */
const SITE = "https://underpass.linoxbt.tech";
const BASE = "/docs/";
const DOCS = `${SITE}/docs`;

const gettingStarted: DefaultTheme.SidebarItem[] = [
  {
    text: "Get started",
    items: [
      { text: "Introduction", link: "/introduction" },
      { text: "How Underpass works", link: "/how-it-works" },
      { text: "Quickstart", link: "/quickstart" },
    ],
  },
];

const guides: DefaultTheme.SidebarItem[] = [
  {
    text: "Before you bridge",
    items: [
      { text: "Wallets", link: "/guides/wallets" },
      { text: "Fees, minimums and gas", link: "/guides/fees" },
    ],
  },
  {
    text: "Move funds",
    items: [
      { text: "Keep: BNB or USDT to shielded ZEC", link: "/guides/bridge-out" },
      { text: "Bring back: shielded ZEC to BNB", link: "/guides/bridge-in" },
      { text: "Invoice: get paid in ZEC", link: "/guides/pay-link" },
      { text: "Spend: pay people from shielded ZEC", link: "/guides/pay-people" },
      { text: "Keep ZEC in a Pocket", link: "/guides/pocket" },
      { text: "Withdraw", link: "/guides/private-exit" },
    ],
  },
  {
    text: "After you bridge",
    items: [
      { text: "Track a transfer", link: "/guides/tracking" },
      { text: "Verify a transfer", link: "/guides/verify" },
      { text: "Ready notifications", link: "/guides/notifications" },
      { text: "Backups and recovery", link: "/guides/recovery" },
      { text: "Troubleshooting", link: "/guides/troubleshooting" },
      { text: "FAQ", link: "/guides/faq" },
    ],
  },
];

const privacy: DefaultTheme.SidebarItem[] = [
  {
    text: "Privacy",
    items: [
      { text: "Privacy model", link: "/privacy/model" },
      { text: "ASP review", link: "/privacy/asp-review" },
      { text: "The anonymity wait", link: "/privacy/anonymity-wait" },
      { text: "Timing and amounts", link: "/privacy/timing-and-amounts" },
      { text: "The privacy receipt", link: "/privacy/receipt" },
    ],
  },
];

const reference: DefaultTheme.SidebarItem[] = [
  {
    text: "Reference",
    items: [
      { text: "Timings", link: "/reference/timings" },
      { text: "Transfer stages", link: "/reference/stages" },
      { text: "Contracts and services", link: "/reference/contracts" },
      { text: "NEAR Intents and confidentiality", link: "/reference/near-intents" },
      { text: "Architecture", link: "/reference/architecture" },
      { text: "Security", link: "/reference/security" },
      { text: "Changelog", link: "/reference/changelog" },
    ],
  },
];

export default defineConfig({
  title: "Underpass Docs",
  titleTemplate: ":title · Underpass Docs",
  description:
    "Documentation for Underpass, the private bridge between BNB Chain and shielded Zcash.",
  lang: "en-US",
  base: BASE,
  cleanUrls: true,
  appearance: "force-dark",
  lastUpdated: false,
  sitemap: { hostname: `${DOCS}/` },
  head: [
    ["link", { rel: "icon", href: `${BASE}favicon.svg`, type: "image/svg+xml" }],
    ["meta", { name: "theme-color", content: "#0a0a0b" }],
    ["meta", { property: "og:type", content: "website" }],
    ["meta", { property: "og:site_name", content: "Underpass Docs" }],
    ["meta", { property: "og:url", content: DOCS }],
    ["link", { rel: "canonical", href: DOCS }],
  ],
  themeConfig: {
    logo: { src: "/logo.svg", alt: "Underpass" },
    siteTitle: "Underpass",
    nav: [
      {
        text: "Get started",
        link: "/introduction",
        activeMatch: "^/(introduction|how-it-works|quickstart)",
      },
      { text: "Guides", link: "/guides/bridge-out", activeMatch: "^/guides/" },
      { text: "Privacy", link: "/privacy/model", activeMatch: "^/privacy/" },
      { text: "Reference", link: "/reference/timings", activeMatch: "^/reference/" },
      { text: "Launch app", link: `${SITE}/app/bridge`, target: "_self" },
    ],
    sidebar: {
      "/guides/": guides,
      "/privacy/": privacy,
      "/reference/": reference,
      "/": gettingStarted,
    },
    outline: { level: [2, 3], label: "On this page" },
    search: { provider: "local" },
    socialLinks: [{ icon: "github", link: "https://github.com/linoxbt/underpass" }],
    docFooter: { prev: "Previous", next: "Next" },
    footer: {
      message: `<a href="/">Underpass app</a> · <a href="${BASE}llms.txt">llms.txt</a> · <a href="${BASE}reference/security">Security</a>`,
      copyright: "Underpass is open source under the MIT license.",
    },
  },
  // Plain-text copies of every page for AI tools and offline reading.
  buildEnd({ outDir, srcDir }) {
    const pages = walk(srcDir)
      .filter((f) => f.endsWith(".md"))
      .sort();
    const index: string[] = [
      "# Underpass Docs",
      "",
      "> Underpass is a private bridge between BNB Chain and shielded Zcash.",
      "",
    ];
    const full: string[] = [];
    for (const file of pages) {
      const rel = relative(srcDir, file).replace(/\.md$/, "");
      const route = rel === "index" ? "/" : `/${rel.replace(/\/index$/, "")}`;
      const text = readFileSync(file, "utf8").replace(/^---[\s\S]*?---\n/, "");
      const title = /^#\s+(.+)$/m.exec(text)?.[1] ?? rel;
      index.push(`- [${title}](${DOCS}${route})`);
      full.push(`<!-- ${DOCS}${route} -->\n${text.trim()}\n`);
    }
    writeFileSync(join(outDir, "llms.txt"), `${index.join("\n")}\n`);
    writeFileSync(join(outDir, "llms-full.txt"), full.join("\n"));
  },
});

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name.startsWith(".") || name === "node_modules" || name === "public") return [];
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
