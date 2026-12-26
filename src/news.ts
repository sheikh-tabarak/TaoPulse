export interface NewsItem {
  url: string;
  source: string;
  title: string;
  published_ts: number;
  relevance: 'TAO' | 'AI' | 'MACRO';
  sentiment_score: number; // -3 to +3
  sentiment_label: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  matched_keywords: string;
}

const FEEDS = [
  {
    source: 'GoogleNews-TAO',
    url: 'https://news.google.com/rss/search?q=Bittensor+OR+%22TAO+crypto%22&hl=en-US&gl=US&ceid=US:en',
    forceTao: true,
  },
  { source: 'Cointelegraph', url: 'https://cointelegraph.com/rss', forceTao: false },
  { source: 'Decrypt', url: 'https://decrypt.co/feed', forceTao: false },
  { source: 'BittensorBlog', url: 'https://blog.bittensor.com/feed', forceTao: true },
];

const BULL_WORDS = [
  'rally', 'surge', 'beats', 'breakout', 'upgrade', 'burn', 'halving', 'etf',
  'grayscale', 'listing', 'listed', 'institutional', 'partnership', 'quantum',
  'revenue', 'adoption', 'bullish', 'soars', 'jumps', 'rebound', 'accumulate',
  'buying', 'approval', 'approved', 'launch', 'integration', 'milestone',
];

const BEAR_WORDS = [
  'hack', 'exploit', 'stolen', 'drain', 'halt', 'crash', 'plunge', 'dump',
  'exit', 'exits', 'delist', 'delisted', 'lawsuit', 'ban', 'sec charges',
  'liquidation', 'bearish', 'sell-off', 'selloff', 'drop', 'drops', 'falls',
  'vulnerability', 'scam', 'rug', 'outage', 'warning', 'ceiling', 'resistance',
  'bears', 'fear', 'downturn', 'slump', 'breach',
];

const TAO_RE = /\b(bittensor|tao|dtao|opentensor|subtensor|subnet|gtao|taostats|v508|v509|v600)\b/i;
const AI_RE = /\b(nvidia|nvda|openai|deepseek|anthropic|ai token|ai crypto|render|fetch|near protocol|decentralized ai|gpu)\b/i;
const MACRO_RE = /\b(bitcoin|btc|fed|fomc|cpi|inflation|tariff|etf|liquidation|crypto market|sec|rate hike|rate cut)\b/i;

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/<[^>]+>/g, '')
    .trim();
}

function scoreHeadline(title: string): { score: number; label: 'BULLISH' | 'BEARISH' | 'NEUTRAL'; matched: string[] } {
  const lower = title.toLowerCase();
  let score = 0;
  const matched: string[] = [];
  for (const w of BULL_WORDS) {
    if (lower.includes(w)) { score += 1; matched.push(`+${w}`); }
  }
  for (const w of BEAR_WORDS) {
    if (lower.includes(w)) {
      const weight = ['hack', 'exploit', 'halt', 'stolen', 'drain', 'delist', 'exit'].includes(w) ? 2 : 1;
      score -= weight;
      matched.push(`-${w}`);
    }
  }
  const clamped = Math.max(-3, Math.min(3, score));
  const label = clamped >= 1 ? 'BULLISH' : (clamped <= -1 ? 'BEARISH' : 'NEUTRAL');
  return { score: clamped, label, matched: matched.slice(0, 5) };
}

function parseRssItems(xml: string, source: string, forceTao: boolean): NewsItem[] {
  const out: NewsItem[] = [];
  const itemMatches = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  for (const block of itemMatches.slice(0, 40)) {
    const titleRaw = (block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1];
    const linkRaw = (block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1];
    const pubRaw = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1];
    if (!titleRaw || !linkRaw) continue;
    const title = decodeXml(titleRaw);
    const url = decodeXml(linkRaw);
    const parsedTs = pubRaw ? Date.parse(decodeXml(pubRaw)) : NaN;
    const published_ts = Number.isFinite(parsedTs) ? parsedTs : Date.now();

    let relevance: 'TAO' | 'AI' | 'MACRO' | null = null;
    if (forceTao || TAO_RE.test(title)) relevance = 'TAO';
    else if (AI_RE.test(title)) relevance = 'AI';
    else if (MACRO_RE.test(title)) relevance = 'MACRO';
    if (!relevance) continue;

    const { score, label, matched } = scoreHeadline(title);
    out.push({
      url,
      source,
      title,
      published_ts,
      relevance,
      sentiment_score: score,
      sentiment_label: label,
      matched_keywords: matched.join(', '),
    });
  }
  return out;
}

export async function fetchLiveNews(): Promise<NewsItem[]> {
  const results = await Promise.allSettled(
    FEEDS.map(async (feed) => {
      const r = await fetch(feed.url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!r.ok) throw new Error(`${feed.source} HTTP ${r.status}`);
      const xml = await r.text();
      return parseRssItems(xml, feed.source, feed.forceTao);
    }),
  );

  const seen = new Set<string>();
  const merged: NewsItem[] = [];
  for (const res of results) {
    if (res.status !== 'fulfilled') continue;
    for (const item of res.value) {
      const key = item.title.toLowerCase().slice(0, 70);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
  }
  merged.sort((a, b) => b.published_ts - a.published_ts);
  return merged;
}
