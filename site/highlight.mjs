/** Colors comments, strings and keywords. Blood has no grammar in the usual highlighters. */
export function highlight(code, lang = "") {
  const comment = lang === "sh" ? /(?<!\S)#.*/ : lang === "text" ? /(?!)/ : /\/\/.*|<!--.*?-->/;
  const string = lang === "text" ? /(?!)/ : /"(?:\\.|[^"\\])*"|`[^`]*`/;
  const words = {
    blood: "namespace|pub|priv|fn|struct|enum|service|layer|let|return|if|else|match|for|in|fail|fails|needs|provide|default|move|mut|try|catch|test|assert|const",
    tsx: "import|export|default|function|from|const|return|type|interface|class|extends|async|await",
    ts: "import|export|default|function|from|const|return|type|interface|class|extends|async|await",
  }[lang];
  const parts = [`(?<c>${comment.source})`, `(?<s>${string.source})`, `(?<k>${words ? `\\b(?:${words})\\b` : "(?!)"})`];
  const tokens = new RegExp(parts.join("|"), "g");
  let html = "";
  let end = 0;
  for (const match of code.matchAll(tokens)) {
    const [kind] = Object.entries(match.groups).find(([, text]) => text !== undefined);
    html += `${escape(code.slice(end, match.index))}<span class="${kind}">${escape(match[0])}</span>`;
    end = match.index + match[0].length;
  }
  return html + escape(code.slice(end));
}

export function escape(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
