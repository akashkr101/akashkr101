import { readFile, writeFile } from "node:fs/promises";

const repository = process.env.GITHUB_REPOSITORY;
const token = process.env.GITHUB_TOKEN;

if (!repository || !token) {
  throw new Error("GITHUB_REPOSITORY and GITHUB_TOKEN are required.");
}

const [owner, profileRepository] = repository.split("/");
if (!owner || !profileRepository) {
  throw new Error(`Invalid GITHUB_REPOSITORY value: ${repository}`);
}

const excludedRepositories = new Set(["test"]);

const now = new Date();
const currentMonthStart = new Date(
  Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
);
const previousMonthStart = new Date(
  Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1),
);
const monthLabel = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
}).format(previousMonthStart);

const response = await fetch(
  `https://api.github.com/users/${owner}/repos?type=owner&sort=pushed&direction=desc&per_page=100`,
  {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
  },
);

if (!response.ok) {
  throw new Error(
    `GitHub API request failed: ${response.status} ${response.statusText}`,
  );
}

const repositories = await response.json();
const recentRepositories = repositories
  .filter((repo) => {
    const pushedAt = new Date(repo.pushed_at);
    return (
      !repo.private &&
      !repo.fork &&
      !repo.archived &&
      !excludedRepositories.has(repo.name) &&
      repo.full_name.toLowerCase() !== repository.toLowerCase() &&
      pushedAt >= previousMonthStart &&
      pushedAt < currentMonthStart
    );
  })
  .sort((left, right) => right.pushed_at.localeCompare(left.pushed_at))
  .slice(0, 5);

const rows = recentRepositories.length
  ? [
      `| Repository | Main language | Last push (UTC) |`,
      `| --- | --- | --- |`,
      ...recentRepositories.map((repo) => {
        const pushedDate = new Date(repo.pushed_at).toISOString().slice(0, 10);
        const language = repo.language || "Not specified";
        return `| [${repo.name}](${repo.html_url}) | ${language} | ${pushedDate} |`;
      }),
    ].join("\n")
  : `_No public repositories were pushed in ${monthLabel}._`;

const generatedSection = [
  `_Public repositories pushed in **${monthLabel}** (up to five most recently updated):_`,
  "",
  rows,
].join("\n");

const readmeUrl = new URL("../README.md", import.meta.url);
const readme = await readFile(readmeUrl, "utf8");
const startMarker = "<!-- monthly-projects:start -->";
const endMarker = "<!-- monthly-projects:end -->";
const startIndex = readme.indexOf(startMarker);
const endIndex = readme.indexOf(endMarker);

if (
  startIndex === -1 ||
  endIndex === -1 ||
  endIndex < startIndex ||
  readme.indexOf(startMarker, startIndex + startMarker.length) !== -1 ||
  readme.indexOf(endMarker, endIndex + endMarker.length) !== -1
) {
  throw new Error(
    "README.md must contain exactly one ordered monthly activity marker pair.",
  );
}

const contentStart = startIndex + startMarker.length;
const updatedReadme =
  readme.slice(0, contentStart) +
  `\n${generatedSection}\n` +
  readme.slice(endIndex);

if (updatedReadme !== readme) {
  await writeFile(readmeUrl, updatedReadme);
  console.log(`Updated the monthly profile activity for ${monthLabel}.`);
} else {
  console.log(`Monthly profile activity for ${monthLabel} is already current.`);
}
