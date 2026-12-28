/** The public items in Blood files, with the `///` comments above them. */
export async function bloodApi(files, namespace) {
  const items = [];
  for (const text of await Promise.all(files)) {
    const lines = text.split("\n");
    let doc = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.startsWith("///")) doc.push(line.slice(3).replace(/^ /, ""));
      else if (line.startsWith("@")) continue;
      else {
        const found = /^pub (fn|struct|enum|service|layer) ([\w.]+)/.exec(line);
        if (found) {
          const [, kind, name] = found;
          const type = kind === "struct" || kind === "enum" || kind === "service";
          items.push({ name, doc: doc.join("\n"), code: type ? publicPart(lines, i) : line.replace(/^pub /, "").replace(/(?<!needs|fails) \{.*$/, ""), lang: "blood", namespace });
        }
        doc = [];
      }
    }
  }
  return items;
}

/** A type's declaration without its private fields. */
function publicPart(lines, start) {
  const first = lines[start].replace(/^pub /, "");
  if (first.endsWith("}")) return first.replace(/\bpub /g, "");
  const end = lines.indexOf("}", start);
  const fields = lines.slice(start + 1, end);
  const kept = [];
  let comments = [];
  for (const line of fields) {
    if (line.trim().startsWith("//")) comments.push(line);
    else {
      if (!line.trim().startsWith("priv ")) kept.push(...comments, line.replace(/^(\s*)pub /, "$1"));
      comments = [];
    }
  }
  return kept.length ? [first, ...kept, "}"].join("\n") : first.replace(/ \{$/, "");
}

/** What the npm entry exports, with the comments above each. */
export async function solidApi(read, entry) {
  const items = [];
  for (const [, names, file] of (await read(entry)).matchAll(/export \{([^}]+)\} from "\.\/([\w-]+)"/g)) {
    const text = await read(`js/${file}.ts`).catch(() => read(`js/${file}.tsx`));
    for (const name of names.split(",").map(name => name.trim().replace(/^type /, "")).filter(Boolean)) {
      const found = new RegExp(`(?:/\\*\\*((?:(?!\\*/)[\\s\\S])*)\\*/\\n)?export ((?:async )?function|class|interface|type|const) ${name}\\b([^\\n]*)`).exec(text);
      if (!found) throw new Error(`${entry} exports ${name}, which is not in js/${file}`);
      const [match, comment = "", kind, tail] = found;
      const body = kind === "interface" ? text.slice(found.index + match.length, text.indexOf("\n}", found.index) + 2) : "";
      const doc = comment.split("\n").map(line => line.replace(/^\s*\*? ?/, "")).join("\n").trim();
      items.push({ name, doc, code: `${kind} ${name}${body ? tail + body : tail.replace(/ \{$/, "")}`, lang: "ts" });
    }
  }
  return items;
}
