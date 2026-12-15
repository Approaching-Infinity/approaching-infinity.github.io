// Editorial context stays outside the audio transcript and searchable text.
// A changed cue needs a fresh editorial check before its note can be reused.
type Passage = { start: number; text: string };
type Note = {
  cue: string;
  episodeHeading?: string;
  text: string;
  source?: { label: string; href: string };
};

const aprilInterviewNote = {
  episodeHeading: "Editor’s Note — April 29, 2026",
  text: "The discussion of 20% reflects an informal conversation about investment objectives and historical experience. The reference to “always” was overly broad. Results varied across measurement periods, and the discussion should not be interpreted as establishing a consistent annual return, an individual investor’s experience, or a guarantee of future performance. Investing involves risk, including loss of principal.",
};

export const transcriptNotes: Record<string, Record<number, Note>> = {
  "approaching-infinity-show-understanding-investment-risk-fund": {
    398: { cue: "target returns over the 20%", ...aprilInterviewNote },
    438: { cue: "always hit that 20", ...aprilInterviewNote },
  },
  "approaching-infinity-why-ai-is-leverage-not-a-strategy": {
    279: {
      cue: "always levered",
      text: "Justin is discussing how exposure to the market varies. Captions disagree on whether he says “is” or “isn’t” before “always levered.” This passage cannot establish the fund’s leverage policy.",
    },
    1478: {
      cue: "everyone wants 10X",
      text: "These multiples illustrate different investor goals. They do not describe a fund’s performance.",
    },
    1511: {
      cue: "10x return in two years",
      text: "Justin is giving an example of what an investor might ask for. No fund result or expected return is established here.",
    },
  },
  "approaching-infinity-s1e27-why-overworking-kills-business": {
    720: {
      cue: "Airtable",
      text: "Airtable reported an $11 billion valuation before its December 2021 funding round. The figures recalled in this conversation differ from that announcement. We could not verify the amounts paid to individual founders.",
      source: { label: "Airtable’s Series F announcement", href: "https://www.airtable.com/newsroom/series-f" },
    },
    814: {
      cue: "Airtable",
      text: "Bending Spoons reported paying $1.30 billion in cash for Formagrid, the company behind Airtable, on September 4, 2026. This purchase price and the earlier fundraising valuation measure different things.",
      source: { label: "Bending Spoons financial statements filed with the SEC", href: "https://www.sec.gov/Archives/edgar/data/2004711/000200471126000027/bsp_ex99-2.htm" },
    },
  },
  "approaching-infinity-s1e28-why-outperformance-rings-alarm": {
    642: {
      cue: "9% annualized",
      text: "The speaker gives a rough historical estimate without specifying the dates or how dividends and fees were treated. Actual returns vary and can be negative.",
    },
    670: {
      cue: "with no risk",
      text: "The speaker is quoting an assumption someone might make. Money market fund yields can change and investors can lose money.",
      source: { label: "SEC guide to money market funds", href: "https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-bulletins/updated-12" },
    },
    1238: {
      cue: "20% annualized",
      text: "The guest gives annualized figures without identifying a specific investment, time period or fees. These figures are unverified. Investors may lose money and may be unable to withdraw it when needed.",
    },
  },
  "from-farmhand-to-fund-manager-stephen-reads-mission-to-democ": {
    596: {
      cue: "net worth",
      text: "Eligibility depends on the offering. The income and net worth examples omit important conditions, and other ways to qualify exist.",
      source: { label: "SEC criteria for accredited investors", href: "https://www.sec.gov/resources-small-businesses/capital-raising-building-blocks/accredited-investors" },
    },
    1405: {
      cue: "95%",
      text: "The guest illustrates how one successful investment can dominate a portfolio. These figures do not establish a typical success rate or payoff.",
    },
  },
  "turning-legal-wins-into-wealth-how-warren-ross-makes-judgmen": {
    1296: {
      cue: "$8,800",
      text: "Warren gives an approximate purchase price from memory. The amount is less clear when he retells the story. The recovery alone does not establish a net return.",
    },
    1394: {
      cue: "$80,000",
      text: "Earlier, Warren estimated that he paid about $8,800 for the judgment. His recap is hard to hear. He describes an $80,000 recovery and mentions legal expenses. The recovery does not establish his net profit.",
    },
  },
  "mastering-healthcare-real-estate-site-selection-strategy-and": {
    1326: {
      cue: "54%",
      text: "The guest recalls one deal over about 18 months. We have not verified its cash flows, costs or annualized return. The total gain and the annual rate cover different periods.",
    },
    1495: {
      cue: "18% IRR",
      text: "This comparison depends on the timing of cash flows, taxes and reinvestment. The percentages illustrate a preference and do not predict investor results.",
    },
  },
  "building-and-scaling-a-bank-inside-the-world-of-globify-bank": {
    2308: {
      cue: "Swiss vaults",
      text: "Giulio is discussing safeguards after the failure of FTX. Swiss regulator FINMA identifies risks that remain when someone else holds crypto assets for you. We could not verify the weekly volumes cited here.",
      source: { label: "FINMA guidance on crypto custody", href: "https://www.finma.ch/en/news/2026/01/20260112-mm-am-01-26" },
    },
  },
  "approaching-infinity-the-success-story-podcast-mastering": {
    391: {
      cue: "100x",
      text: "The extreme example illustrates speculation. It gives no indication of likely returns.",
    },
    491: {
      cue: "fund Y",
      text: "This is an example of chasing someone else’s reported gains. The speaker is not reporting a fund result.",
    },
  },
  "approaching-infinity-ceo-responsibility-engineering": {
    494: {
      cue: "invested alongside",
      text: "Justin is describing his own firm. Investing alongside clients does not guarantee identical terms, eliminate conflicts or protect against losses.",
    },
  },
  "championing-female-leadership-and-empowering-women-ceos-fina": {
    875: {
      cue: "outperform",
      text: "The guest is explaining the premise behind an investment strategy. This passage provides no evidence of actual outperformance.",
    },
  },
  "why-you-should-start-a-fund": {
    268: {
      cue: "100x",
      text: "The speaker describes potential upside. The episode does not establish how common such gains are. An early investment can lose all its value.",
    },
  },
  "the-founder-s-guide-to-financial-frontiers-jonathan-nelson-s": {
    658: {
      cue: "200 to 300% growth",
      text: "Jonathan gives his view of the growth a startup might need. This is neither a requirement for all companies nor an investor return.",
    },
    975: {
      cue: "growth rate",
      text: "This founder example is hypothetical. The growth figure is unclear in the audio and should not be used as a benchmark.",
    },
  },
};

export function notesForTranscript(id: string, passages: Passage[]) {
  const notes = new Map<number, Note>();
  for (const [timestamp, note] of Object.entries(transcriptNotes[id] ?? {})) {
    const start = Number(timestamp);
    const passage = passages.find(p => p.start === start);
    if (!passage?.text.includes(note.cue)) {
      throw new Error(`Review the editorial note on ${id} at ${timestamp}s. Its transcript cue changed.`);
    }
    notes.set(start, note);
  }
  return notes;
}

// New investment discussions get a general disclosure. Specific claims need editorial review.
export function discussesInvesting(passages: Passage[]) {
  return passages.some(({ text }) =>
    /\b(?:hedge funds?|investment funds?|investor returns?|investment strateg(?:y|ies)|portfolio returns?|accredited investors?|angel invest(?:ors?|ing)|private placements?|annualized returns?|capital gains|stock options|venture capital|risk tolerance|investment advice|limited partners?|mutual funds?|investment portfolio|stock market|bond market)\b/i.test(text));
}
