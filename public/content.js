// Shared page copy. Used by the browser app and by scripts/build-site.mjs, which writes it into the
// HTML at build time so search engines and visitors without JavaScript can read it. No DOM access here.
import { FACTORS, RATINGS } from "./metrics.js";

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const CLASS_NAMES = { stocks: "Stocks", bonds: "Government bonds", currencies: "Currencies", virtual: "Virtual assets", commodities: "Commodities" };

// Ratings and wording follow the Beyond Insights F.A.C.T. Toolkit.
export const LEARN = {
  capital: {
    text: [
      "Capital requirements play a significant role in the choice of financial asset type for a retail investor or trader, as they can determine the amount of money an individual needs to invest in a particular asset type. Some asset types, such as stocks and currencies, may require relatively lower capital compared to other asset types such as bonds and commodities.",
      "Someone with limited capital may prefer asset types with lower capital requirements, as it may be easier to enter the market and maintain a diverse portfolio. Those with larger capital reserves may be more willing to invest in higher capital requirement asset types where the returns are relatively more predictable.",
    ],
    stars: ["Very High Capital Requirement", "High Capital Requirement", "Low Capital Requirement"],
  },
  complexity: {
    text: [
      "Complex assets, such as commodities, crypto and NFTs, may require a higher level of expertise and a more sophisticated understanding of the financial market. They can be difficult to understand, may require specialised knowledge to fully grasp their potential risks and rewards, and may carry higher risks than straightforward assets like stocks when you do not fully understand them.",
      "Investors who prefer lower complexity may choose simpler investment strategies with potentially lower returns but also lower risks.",
    ],
    stars: ["High Complexity, takes significant time to understand", "Medium Complexity, takes more time to understand", "Low Complexity, easier to understand"],
  },
  experience: {
    text: [
      "Experience level correlates to the complexity of the asset. The more experience you have with the financial market, the more comfortable you may be with higher-risk assets and more complex and sophisticated assets.",
      "Someone with extensive experience may feel more comfortable investing in higher risk and sophisticated assets like commodities, while someone very new to the financial market may want to start with a more diversified portfolio, either through individual stocks or Exchange Traded Funds (ETFs).",
    ],
    stars: ["Significant experience required, not suitable for beginners", "Some experience required, less suitable for beginners", "Less experience required, suitable for beginners"],
  },
  risk: {
    text: [
      "Different asset types have different levels of risk exposure, which can be influenced by factors such as the volatility of the underlying market, the maturity of the investment, and the level of leverage or debt associated with the investment.",
      "Stocks and equities, for example, are generally considered to have a higher level of risk exposure compared to bonds and fixed-income securities, because the value of stocks is subject to sudden and unpredictable changes in response to economic and market factors. Bonds and other fixed-income investments are generally less volatile and may offer a more predictable stream of income.",
    ],
    stars: ["High Risk Exposure, only for people with a large risk appetite", "Relatively Higher Risk Exposure", "Less Risk Exposure, suitable as a hedge, or suitable for very risk-averse people"],
  },
  versatility: {
    text: [
      "The versatility of an asset refers to its ability to be traded long or short term, and whether it can be used to trade in different market directions. This matters because market conditions change, and different trading strategies are needed to adapt.",
      "Stocks, for example, are versatile as they can be traded both long and short term, and can be used in different market conditions, enabling investors to profit from both upward and downward price movements. This is known as trading in both bullish and bearish markets. In contrast, bonds are the least versatile among all assets. They are meant for long-term investment, and it will not make sense to trade bonds within a short period of time.",
    ],
    stars: ["Not versatile, only worthwhile if the price goes up", "Relatively versatile, can be traded in both directions (up or down)", "Highly versatile, can be utilised in any market conditions, even when the price is stagnant"],
  },
};

const stars = (n) => `<span class="dots" aria-hidden="true">${"&#9733;".repeat(n)}<span class="off">${"&#9733;".repeat(3 - n)}</span></span>`;

export function learnGridHTML() {
  return FACTORS.map((f) => {
    const L = LEARN[f.id];
    return `<div class="learn-item"><h3>${esc(f.label)}</h3>${L.text.map((t) => `<p>${esc(t)}</p>`).join("")}<div class="scale"><b>How the toolkit rates it</b>${[3, 2, 1].map((n) => `<div class="srow">${stars(n)} <span>${esc(L.stars[n - 1])}</span></div>`).join("")}</div></div>`;
  }).join("");
}

export function learnTableHTML() {
  return `<thead><tr><th scope="col">Asset class</th>${FACTORS.map((f) => `<th scope="col">${esc(f.label)}</th>`).join("")}</tr></thead><tbody>` +
    Object.keys(RATINGS).map((id) => `<tr><th scope="row">${esc(CLASS_NAMES[id] || id)}</th>${FACTORS.map((f) => `<td><span role="img" aria-label="${RATINGS[id][f.id]} out of 3 stars">${stars(RATINGS[id][f.id])}</span></td>`).join("")}</tr>`).join("") + "</tbody>";
}

// Plain-language definitions. Short, factual, no recommendations.
export const CLASSES = [
  { id: "stocks", text: "Shares of ownership in companies. Prices move with company results and the wider economy, and some companies share profits with owners as dividends." },
  { id: "bonds", text: "Loans to a government that pay interest and return the original amount on a set date. Prices still rise and fall when interest rates change." },
  { id: "currencies", text: "The value of one country's money measured against another's. Exchange rates move with interest rates, trade and policy. Malaysian residents, please read the note on currencies in the footer." },
  { id: "virtual", text: "Digital assets such as Bitcoin and Ether that are recorded on blockchains and trade around the clock. Prices can change sharply in a short time." },
  { id: "commodities", text: "Raw materials such as gold and silver. Gold is often looked at as a store of value, but its price still rises and falls." },
];

export function classesHTML() {
  return CLASSES.map((c) => `<li class="class-item"><h3>${esc(CLASS_NAMES[c.id])}</h3><p>${esc(c.text)}</p></li>`).join("");
}

// Visible FAQ. The build also turns this list into FAQPage structured data, so the two always match.
export const FAQ = [
  { q: "What is the Financial Asset Comparison Toolkit?",
    a: "It is a free learning tool from Beyond Insights. You answer five short questions, see which asset class is closest to what you need, then compare stocks, government bonds, currencies, virtual assets and commodities using real monthly history." },
  { q: "Is this financial advice?",
    a: "No. The tool is for education and general reference only. Beyond Insights is not a licensed financial adviser, and nothing here is an offer or recommendation to buy, sell or hold any asset. Past performance is not indicative of future performance." },
  { q: "What are the five F.A.C.T. factors?",
    a: "Capital requirements, complexity, experience level, risk exposure and versatility of the asset. Each asset class is rated from one to three stars on each factor in the Beyond Insights F.A.C.T. Toolkit, and a bigger, more balanced shape means the asset is more accessible for beginners." },
  { q: "Where does the market data come from?",
    a: "Historical prices and dividends come from Twelve Data, a market data provider, and are refreshed monthly. We turn them into monthly returns. Figures come from a third party and may contain errors or omissions." },
  { q: "Why are the examples mostly US funds and markets?",
    a: "Examples such as SPY, QQQ, IEF, TLT and SHY trade publicly and have long published price histories, so the comparison is easy to check. They are shown only to illustrate how each asset class has behaved. They are not recommendations." },
  { q: "What is the difference between total return and price return?",
    a: "Price return counts only the change in price. Total return also adds the dividends or interest paid. This tool shows total returns for stocks and government bonds, and price changes for currencies, virtual assets, gold and silver." },
  { q: "Can I see the results in Malaysian ringgit?",
    a: "Yes. Switch the currency from USD to MYR. Each month's return is converted using the month-end USD/MYR exchange rate, so you can see how exchange-rate moves changed the result for a ringgit investor." },
];

export function faqHTML() {
  return FAQ.map((f) => `<details class="faq-item"><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("");
}
