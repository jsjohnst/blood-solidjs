// Prints what CHANGELOG.md says about the version in package.json, after checking that every file
// agrees on that version. With an argument, such as `v0.2.0`, the tag has to agree too.
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const fail = why => {
  console.error(why);
  process.exit(1);
};

const { version } = JSON.parse(read("package.json"));
const tag = process.argv[2];
if (tag && tag !== `v${version}`) fail(`the tag is ${tag}, but package.json says ${version}`);
if (JSON.parse(read("package-lock.json")).version !== version) fail(`package-lock.json is not at ${version}: run npm install`);
for (const path of ["solid/package.blood", "solid/ssr/package.blood"]) {
  const found = /^ {4}version: "(.+)"$/m.exec(read(path))?.[1];
  if (found !== version) fail(`${path} says ${found}, but package.json says ${version}`);
}
const readme = new Set([...read("README.md").matchAll(/(?:tag: "|blood-solidjs#)v([\d.]+)/g)].map(match => match[1]));
if (readme.size !== 1 || !readme.has(version)) fail(`README.md installs ${[...readme].join(" and ")}, but package.json says ${version}`);
const notes = read("CHANGELOG.md").split(/^## /m).find(part => part.startsWith(`${version}\n`));
if (!notes) fail(`CHANGELOG.md has nothing about ${version}`);
console.log(notes.slice(version.length).trim());
