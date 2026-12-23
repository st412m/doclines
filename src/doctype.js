const PROLOG_WS = /[ \t\r\n\f]+/y;
const DOCTYPE_START = /<!DOCTYPE[ \t\r\n\f]+/iy;
const SUBSET_END = /\][ \t\r\n\f]*>/y;
const DECL_CHUNK = /[^<"'\[\]>]+/y;
const DECL_COMMENT = /<!--[\s\S]*?-->/y;
const DECL_PI = /<\?[\s\S]*?\?>/y;
const DECL_DOUBLE = /"[^"]*"/y;
const DECL_SINGLE = /'[^']*'/y;

function matchEnd(re, text, at) {
  re.lastIndex = at;
  return re.test(text) ? re.lastIndex : -1;
}

// Remove a complete DOCTYPE from the prolog.
export function stripDoctype(text, { internalSubsetOnly = false } = {}) {
  let at = 0;
  for (;;) {
    let re;
    if (text.startsWith('<!--', at)) re = DECL_COMMENT;
    else if (text.startsWith('<?', at)) re = DECL_PI;
    else re = PROLOG_WS;
    const end = matchEnd(re, text, at);
    if (end < 0) break;
    at = end;
  }
  const start = at;
  at = matchEnd(DOCTYPE_START, text, at);
  if (at < 0) return text;
  let subset = false;
  while (at < text.length) {
    let re;
    if (text.startsWith('<!--', at)) re = DECL_COMMENT;
    else if (text.startsWith('<?', at)) re = DECL_PI;
    else if (text[at] === '"') re = DECL_DOUBLE;
    else if (text[at] === "'") re = DECL_SINGLE;
    if (re) {
      const end = matchEnd(re, text, at);
      if (end < 0) return text;
      at = end;
      continue;
    }
    if (!subset) {
      if (text[at] === '>') return internalSubsetOnly ? text : text.slice(0, start) + text.slice(at + 1);
      if (text[at] === '[') subset = true;
    } else if (text[at] === ']') {
      const end = matchEnd(SUBSET_END, text, at);
      if (end >= 0) return text.slice(0, start) + text.slice(end);
    }
    const end = matchEnd(DECL_CHUNK, text, at);
    at = end < 0 ? at + 1 : end;
  }
  return text;
}
