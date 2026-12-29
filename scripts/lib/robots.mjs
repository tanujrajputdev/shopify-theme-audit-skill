// robots.txt evaluation as crawlers do it (RFC 9309): the most specific matching group
// applies on its own, and within it the longest matching rule wins, Allow beating a tie.
export const AI_SEARCH_BOTS = {
  'OAI-SearchBot': 'ChatGPT search answers',
  'Claude-SearchBot': "Claude's search results",
  PerplexityBot: 'Perplexity answers',
};
export const AI_TRAINING_BOTS = ['GPTBot', 'ClaudeBot', 'CCBot'];

export function parseRobots(text) {
  const groups = [];
  let current = null;
  let collectingAgents = false;
  text.split('\n').forEach((raw, i) => {
    const m = raw.replace(/#.*/, '').match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i);
    if (!m) return;
    const key = m[1].toLowerCase();
    if (key === 'user-agent') {
      if (!collectingAgents) groups.push((current = { agents: [], rules: [] }));
      collectingAgents = true;
      current.agents.push(m[2].toLowerCase());
    } else if (key === 'allow' || key === 'disallow') {
      collectingAgents = false;
      if (current && m[2]) current.rules.push({ allow: key === 'allow', path: m[2], line: i + 1 });
    }
  });
  return groups;
}

const matches = (pattern, path) => {
  const anchored = pattern.endsWith('$');
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split('*')
    .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${body}${anchored ? '$' : ''}`).test(path);
};

/** The rule that blocks `bot` from `path`, or null if it may crawl it. */
export function blockingRule(groups, bot, path) {
  const name = bot.toLowerCase();
  let own = groups.filter((g) => g.agents.includes(name));
  if (!own.length) own = groups.filter((g) => g.agents.includes('*'));
  const hits = own.flatMap((g) => g.rules).filter((r) => matches(r.path, path));
  hits.sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow));
  return hits[0] && !hits[0].allow ? hits[0] : null;
}
