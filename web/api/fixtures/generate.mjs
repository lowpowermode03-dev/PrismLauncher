/**
 * Regenerates the bundled catalogue snapshot in this folder.
 *
 * The snapshot is what Prism Web serves when piston-meta / Modrinth / loader
 * meta are unreachable (offline demo, air-gapped preview, rate limit). It is a
 * *synthetic* but structurally faithful capture: same shapes as the upstream
 * APIs so the UI code has exactly one code path.
 *
 *   node web/api/fixtures/generate.mjs
 */
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

const releases = [
  "1.21.8", "1.21.7", "1.21.6", "1.21.5", "1.21.4", "1.21.3", "1.21.2", "1.21.1", "1.21",
  "1.20.6", "1.20.4", "1.20.2", "1.20.1", "1.20", "1.19.4", "1.19.2", "1.19", "1.18.2",
  "1.18.1", "1.18", "1.17.1", "1.17", "1.16.5", "1.16.4", "1.16.3", "1.16.2", "1.16.1",
  "1.15.2", "1.15.1", "1.15", "1.14.4", "1.14.3", "1.14.2", "1.14.1", "1.14", "1.13.2",
  "1.12.2", "1.12.1", "1.12", "1.11.2", "1.11", "1.10.2", "1.9.4", "1.8.9", "1.7.10",
];
const snapshots = [
  "25w45a", "25w44a", "25w43a", "25w42a", "25w41a", "25w40a", "25w39a", "25w38a", "25w37a",
  "25w36b", "25w36a", "25w35a", "25w34b", "25w34a", "25w33a", "25w32a", "25w31a", "25w30a",
];

const tag = (type, id, i) => {
  const base = Date.parse("2025-11-20T12:00:00Z") - i * 24 * 3600 * 1000;
  return { id, type, releaseTime: new Date(base).toISOString(), url: "" };
};

const minecraft = {
  latest: { release: releases[0], snapshot: snapshots[0] },
  versions: [
    ...snapshots.map((id, i) => tag("snapshot", id, i)),
    ...releases.map((id, i) => tag("release", id, i * 9 + 30)),
    ...["b1.7.3", "b1.2_01", "a1.2.6", "a1.1.2_01", "c0.30_01c"].map((id, i) =>
      tag(id.startsWith("a") ? "old_alpha" : "old_beta", id, 400 + i),
    ),
  ],
};

const loaders = {
  fabric: [
    "0.17.2", "0.17.1", "0.17.0", "0.16.14", "0.16.10", "0.16.9", "0.16.5", "0.16.0",
    "0.15.11", "0.15.6", "0.15.0", "0.14.25", "0.14.21", "0.14.11", "0.13.3", "0.12.12",
  ].map((version) => ({ version, stable: true })),
  quilt: [
    "0.27.1", "0.27.0", "0.26.4", "0.26.0", "0.25.0", "0.24.0", "0.23.1", "0.22.0", "0.20.0",
  ].map((version) => ({ version, stable: true })),
  forge: [
    "58.0.5", "58.0.4", "58.0.0", "57.0.3", "56.0.1", "55.1.0", "54.1.9", "53.0.0", "52.0.2",
    "51.0.33", "50.1.0", "49.0.3", "48.1.0", "47.4.0", "47.2.0", "46.0.14", "45.1.0", "44.1.23",
    "43.3.13", "41.1.0", "40.2.0", "39.1.2", "38.0.17", "36.2.39", "31.2.57", "28.1.117",
  ].map((version) => ({ version, stable: true })),
  neoforge: [
    "21.8.32", "21.8.20", "21.8.5", "21.7.11", "21.6.4", "21.5.9", "21.4.100", "21.3.56",
    "21.2.86", "21.1.209", "21.0.167", "20.6.119", "20.4.237",
  ].map((version) => ({ version, stable: true })),
};

/* -------------------------------------------------------------------------- */
/* Modrinth snapshot                                                           */
/* -------------------------------------------------------------------------- */

const mods = [
  {
    projectId: "P7dR8mSH", slug: "fabric-api", title: "Fabric API",
    author: "modmuss50", description: "Lightweight and modular API providing common hooks and intercompatibility measures utilized by mods using the Fabric toolchain.",
    downloads: 738420155, follows: 219441, categories: ["Library", "Fabric"],
    loaders: ["fabric", "quilt"], versions: ["1.21.8", "1.21.4", "1.21.1", "1.20.1", "1.19.4", "1.18.2", "1.17.1", "1.16.5"],
    iconUrl: "https://cdn.modrinth.com/data/P7dR8mSH/icon.png",
    accent: "#dbd0b4",
  },
  {
    projectId: "YL57xq9U", slug: "iris", title: "Iris Shaders",
    author: "coderbot", description: "A modern shader pack loader for Minecraft, compatible with OptiFine shader packs and designed for performance.",
    downloads: 143002211, follows: 87310, categories: ["Optimization", "Fabric", "NeoForge"],
    loaders: ["fabric", "neoforge"], versions: ["1.21.8", "1.21.4", "1.21.1", "1.20.1", "1.19.4", "1.18.2"],
    iconUrl: "", accent: "#4f9bd9",
  },
  {
    projectId: "AANobbMI", slug: "sodium", title: "Sodium",
    author: "jellysquid3", description: "A modern rendering engine for Minecraft which greatly improves performance and graphical quality.",
    downloads: 312884412, follows: 140228, categories: ["Optimization", "Fabric"],
    loaders: ["fabric", "neoforge", "quilt"], versions: ["1.21.8", "1.21.4", "1.21.1", "1.20.1", "1.19.4", "1.18.2"],
    iconUrl: "https://cdn.modrinth.com/data/AANobbMI/icon.png",
    accent: "#b8d94f",
  },
  {
    projectId: "1IjD5062", slug: "modmenu", title: "Mod Menu",
    author: "Prospector", description: "Adds a mod menu to view the list of mods you have installed, with per-mod configuration screens.",
    downloads: 264553901, follows: 50114, categories: ["Utility", "Fabric"],
    loaders: ["fabric", "quilt"], versions: ["1.21.8", "1.21.4", "1.21.1", "1.20.1", "1.19.4"],
    iconUrl: "", accent: "#7a5cd6",
  },
  {
    projectId: "P3R8sXtD", slug: "jei", title: "Just Enough Items",
    author: "mezz", description: "JEI is an item and recipe viewing mod for Minecraft, built from the ground up for stability and performance.",
    downloads: 198442011, follows: 44102, categories: ["Utility", "Forge", "NeoForge"],
    loaders: ["forge", "neoforge", "fabric"], versions: ["1.21.8", "1.21.1", "1.20.1", "1.19.2", "1.18.2", "1.16.5", "1.12.2"],
    iconUrl: "", accent: "#d9a34f",
  },
  {
    projectId: "mOgUt4GM", slug: "modmenu-2", title: "Create",
    author: "simibubi", description: "Aesthetic technology that empowers the player. Rotational power, contraptions, trains and automated engineering.",
    downloads: 132445902, follows: 99214, categories: ["Technology", "Forge", "NeoForge"],
    loaders: ["forge", "neoforge", "fabric"], versions: ["1.21.1", "1.20.1", "1.19.2", "1.18.2", "1.16.5"],
    iconUrl: "", accent: "#e0b04a",
  },
  {
    projectId: "9s6osm5g", slug: "cloth-config", title: "Cloth Config API",
    author: "shedaniel", description: "Configuration library for Minecraft mods, offering a clean config screen builder.",
    downloads: 241900112, follows: 31002, categories: ["Library", "Fabric", "Forge"],
    loaders: ["fabric", "forge", "neoforge", "quilt"], versions: ["1.21.8", "1.21.4", "1.21.1", "1.20.1", "1.19.4"],
    iconUrl: "", accent: "#5cc2a8",
  },
  {
    projectId: "u6dRKJwZ", slug: "lithium", title: "Lithium",
    author: "jellysquid3", description: "No-compromises game logic and performance optimization mod that works on both the client and server.",
    downloads: 175620331, follows: 61200, categories: ["Optimization", "Fabric", "NeoForge"],
    loaders: ["fabric", "quilt", "neoforge"], versions: ["1.21.8", "1.21.4", "1.21.1", "1.20.1", "1.19.4"],
    iconUrl: "", accent: "#7fd0f2",
  },
  {
    projectId: "gvQqBUqZ", slug: "sodium-extra", title: "Sodium Extra",
    author: "FlashyReese", description: "Features that shouldn't be in Sodium, like fog control, particles toggles and entity distance settings.",
    downloads: 91200441, follows: 22110, categories: ["Optimization", "Fabric"],
    loaders: ["fabric"], versions: ["1.21.8", "1.21.4", "1.21.1", "1.20.1"],
    iconUrl: "", accent: "#f28fb7",
  },
  {
    projectId: "Rr5lXpFB", slug: "apple-skin", title: "AppleSkin",
    author: "squeek502", description: "Adds food-related HUD information: hunger and saturation values, plus the effects of food you are holding.",
    downloads: 89440211, follows: 18990, categories: ["Utility", "Fabric", "Forge"],
    loaders: ["fabric", "forge", "neoforge"], versions: ["1.21.8", "1.21.1", "1.20.1", "1.19.2"],
    iconUrl: "", accent: "#e06a6a",
  },
  {
    projectId: "XpXpXpXp", slug: "journeymap", title: "JourneyMap",
    author: "techbrew", description: "Real-time mapping in game or in a web browser as you explore, with waypoints and death markers.",
    downloads: 76220114, follows: 26330, categories: ["Utility", "Adventure"],
    loaders: ["forge", "neoforge", "fabric"], versions: ["1.21.8", "1.21.1", "1.20.1", "1.18.2"],
    iconUrl: "", accent: "#6ac2a0",
  },
  {
    projectId: "hYyQzYqH", slug: "distant-horizons", title: "Distant Horizons",
    author: "jeseibel", description: "A Level-of-Detail rewrite that lets you see incredibly far into the distance without destroying your framerate.",
    downloads: 58200411, follows: 40122, categories: ["Optimization", "Fabric", "Forge"],
    loaders: ["fabric", "forge", "neoforge"], versions: ["1.21.8", "1.21.4", "1.21.1", "1.20.1"],
    iconUrl: "", accent: "#8fb0f2",
  },
];

const modpacks = [
  {
    projectId: "1KVo5zza", slug: "fabulously-optimized", title: "Fabulously Optimized",
    author: "robotkoer", description: "A simple, fast, and stable performance-focused modpack that keeps vanilla features. Runs great on low-end PCs.",
    downloads: 114002211, follows: 48210, categories: ["Optimization", "Lightweight"],
    loaders: ["fabric"], versions: ["1.21.8", "1.21.4", "1.21.1", "1.20.1"],
    iconUrl: "", accent: "#6bd6a3",
  },
  {
    projectId: "9aC9b8f7", slug: "create-above-and-beyond", title: "Create: Above and Beyond",
    author: "simibubi", description: "A technology-focused questing pack built around Create's rotational power and automation systems.",
    downloads: 44300211, follows: 30880, categories: ["Technology", "Questing"],
    loaders: ["forge"], versions: ["1.18.2", "1.16.5"],
    iconUrl: "", accent: "#e0b04a",
  },
  {
    projectId: "bB9d3T3d", slug: "atm10", title: "All the Mods 10",
    author: "ATM Team", description: "Kitchen-sink pack with 400+ mods spanning tech, magic, exploration and questing. The kitchen sink, fully plumbed.",
    downloads: 27100911, follows: 21100, categories: ["Adventure", "Technology", "Kitchen Sink"],
    loaders: ["neoforge"], versions: ["1.21.1"],
    iconUrl: "", accent: "#c774d6",
  },
  {
    projectId: "7d3d4t29", slug: "better-mc3", title: "Better MC [FORGE] BMC3",
    author: "Luna Pixel", description: "A questing and exploration pack with new biomes, dungeons and bosses, tuned to stay playable.",
    downloads: 19880911, follows: 15400, categories: ["Adventure", "Exploration"],
    loaders: ["forge"], versions: ["1.20.1", "1.19.2"],
    iconUrl: "", accent: "#7a9fd6",
  },
  {
    projectId: "5ff1b9e2", slug: "cobblemon-official", title: "Cobblemon Official Modpack",
    author: "Cobblemon", description: "Catch, battle and train Pokémon-style creatures in Minecraft with the Cobblemon mod and friends.",
    downloads: 15220411, follows: 29400, categories: ["Adventure", "Magic"],
    loaders: ["fabric", "neoforge"], versions: ["1.21.1", "1.20.1"],
    iconUrl: "", accent: "#d66a8f",
  },
  {
    projectId: "0d8a2c31", slug: "vault-hunters-3", title: "Vault Hunters 3",
    author: "Iskall85", description: "RPG-style progression in procedurally generated vaults, with loot, skills and abilities to grind.",
    downloads: 11220911, follows: 18600, categories: ["Adventure", "RPG"],
    loaders: ["forge"], versions: ["1.18.2"],
    iconUrl: "", accent: "#6ad6c2",
  },
];

const shaders = [
  { title: "Complementary Reimagined", author: "EminGT", description: "Clean, well-balanced shader pack with excellent performance and matching vanilla aesthetics." },
  { title: "BSL Shaders", author: "capttatsu", description: "Classic stylised shader pack with soft lighting, waving foliage and custom sky." },
  { title: "Sildur's Vibrant Shaders", author: "Sildur", description: "Highly customisable shader pack, from lightweight to extreme, with vibrant lighting." },
  { title: "Photon Shader", author: "SixthSurge", description: "Ray-traced-quality lighting effects with a focus on realistic sun/moon shadows and volumetrics." },
  { title: "MakeUp - Ultra Fast", author: "XT_Xur", description: "Designed for low-end machines: full shader features at a fraction of the cost." },
];

const resourcepacks = [
  { title: "Faithful 32x", author: "Faithful Team", description: "Doubles the resolution of every vanilla texture while keeping the original art direction." },
  { title: "Fresh Animations", author: "FreshLX", description: "OptiFine-style animated mob models that breathe life into every creature." },
  { title: "Stay True", author: "Persistence", description: "A subtle vanilla-plus texture pack that stays true to the original look." },
  { title: "Better Leaves", author: "Motto", description: "Fixes vanilla leaf block culling so tree canopies look full and lush." },
];

function makeEntries(type, items, loadersFor, versionsFor, baseDownloads) {
  return items.map((item, i) => {
    const projectId = item.projectId || `${type.slice(0, 2).toUpperCase()}${String(100000 + i).slice(0, 5)}`;
    const slug = item.slug || item.title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const versionList = versionsFor(item, i).map((v, j) => ({
      id: `${projectId}-${v.mc}-${j}`,
      name: `${item.title} ${v.number}`,
      versionNumber: v.number,
      versionType: "release",
      gameVersions: [v.mc],
      loaders: v.loaders,
      downloads: 1000 + ((i * 7919 + j * 104729) % 900000),
      datePublished: new Date(Date.now() - (j + 1) * 26 * 864e5).toISOString(),
      dependencies: [],
      files: [
        {
          url: `https://cdn.modrinth.com/data/${projectId}/versions/${projectId}-${v.mc}.jar`,
          filename: `${slug}-${v.number}.${type === "mod" ? "jar" : "zip"}`,
          size: 120000 + ((i * 977 + j * 31) % 2000000),
          primary: true,
          hashes: {},
        },
      ],
    }));
    return {
      projectId,
      slug,
      title: item.title,
      author: item.author,
      description: item.description,
      iconUrl: "",
      iconSeed: item.title.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase(),
      accent: item.accent || ["#7c5cff", "#4bd6a3", "#f2a34b", "#5cb8f2", "#f26a9a"][i % 5],
      downloads: item.downloads || baseDownloads + ((i * 524287) % 50000000),
      follows: item.follows || 1000 + ((i * 7919) % 60000),
      categories: item.categories || [],
      loaders: loadersFor(item),
      versions: [...new Set(versionsFor(item, i).map((x) => x.mc))],
      type,
      versionList,
      body: `${item.description}\n\nThis entry ships with the bundled offline catalogue snapshot so Prism Web stays fully explorable without internet access. When the API can reach Modrinth you get the real description, changelog, gallery and download hashes instead.`,
    };
  });
}

const modLoaderPool = (item) => item.loaders;
const modVersionPool = (item, i) => {
  const mcs = item.versions;
  return mcs.slice(0, 3).map((mc, j) => ({
    mc,
    number: `1.${i + 2}.${j}`,
    loaders: item.loaders,
  }));
};
const packVersionPool = (item, i) =>
  item.versions.map((mc, j) => ({
    mc,
    number: `${i + 1}.${j}.${(i * 3 + j) % 10}`,
    loaders: item.loaders,
  }));
const packLoaderPool = (item) => item.loaders;
const shaderVersionPool = (item, i) => [
  { mc: "1.21.8", number: `r${i + 1}.0`, loaders: ["iris"] },
  { mc: "1.21.1", number: `r${i}.4`, loaders: ["iris"] },
];
const resourceVersionPool = (item, i) => [
  { mc: "1.21.8", number: `${i + 20}.0`, loaders: ["minecraft"] },
];

const entries = [
  ...makeEntries("mod", mods, modLoaderPool, modVersionPool, 2000000),
  ...makeEntries("modpack", modpacks, packLoaderPool, packVersionPool, 500000),
  ...makeEntries("shader", shaders, () => ["iris"], shaderVersionPool, 300000),
  ...makeEntries("resourcepack", resourcepacks, () => ["minecraft"], resourceVersionPool, 200000),
];

await writeFile(join(HERE, "minecraft-versions.json"), JSON.stringify(minecraft, null, 2));
await writeFile(join(HERE, "loaders.json"), JSON.stringify(loaders, null, 2));
await writeFile(
  join(HERE, "modrinth.json"),
  JSON.stringify(
    { capturedAt: "2026-11-28", hits: entries },
    null,
    2,
  ),
);

const news = {
  capturedAt: "2026-12-01",
  posts: [
    {
      title: "Prism Web is here",
      author: "Prism Launcher team",
      date: "2026-12-01",
      category: "Announcement",
      summary:
        "A browser port of the launcher: manage instances, browse Modrinth and build packs from any machine with a browser. Instances live in your browser storage and can be exported as Prism-compatible zips.",
      url: "https://prismlauncher.org/news/prism-web",
    },
    {
      title: "Prism Launcher 9.4 released",
      author: "Prism Launcher team",
      date: "2026-11-14",
      category: "Release",
      summary:
        "NeoForge 21.9 support, faster mod resolution, a rewritten instance export dialog and 40% faster cold start on Windows.",
      url: "https://prismlauncher.org/news/9.4",
    },
    {
      title: "Account sign-in changes",
      author: "Prism Launcher team",
      date: "2026-10-30",
      category: "Maintenance",
      summary:
        "Microsoft moved device-code sign-in to the new identity endpoint. Desktop builds 9.3.2+ already carry the fix; the web port links out to the official sign-in page.",
      url: "https://prismlauncher.org/news/account-signin",
    },
    {
      title: "Translation drive: 100 languages",
      author: "Prism Launcher team",
      date: "2026-10-02",
      category: "Community",
      summary:
        "Thanks to Weblate contributors, the launcher is now over 90% translated in 34 languages. Help us finish the last strings.",
      url: "https://prismlauncher.org/news/translations",
    },
  ],
};

await writeFile(join(HERE, "news.json"), JSON.stringify(news, null, 2));
console.log(`wrote fixtures: ${entries.length} catalogue entries`);
