import ChartCrosshair, { CrosshairProvider, type Reading } from "@/components/public/EconomyCrosshair";
import styles from "@/components/public/Public.module.css";
import { chartPath, type Point } from "@/lib/public/economy";
import { formatNumber } from "@/lib/public/format";
import { buyPrice, keyStocks, priceCurve, sellPrice, type Terms } from "@/lib/shops/price";

import shop from "./Shops.module.css";

const WIDTH = 300;
const HEIGHT = 110;

/**
 * One item's price against the shop's stock of it: what you pay (yellow) and
 * what the shop pays you (light blue), from an empty shop to past the point
 * where the price stops moving.
 *
 * Drawn the census's way and with its pieces (`EconomyChart`): an inline SVG
 * on the server, `chartPath` doing the scaling, the ends labelled underneath
 * rather than inside a stretched viewBox, and the census's crosshair over the
 * top for a reading at any stock. Both lines share one range, so the gap
 * between them is the real gap. The table under it gives the same curve at
 * the stock levels worth knowing, for anybody who would rather read numbers
 * than a line — or has scripting off.
 */
export default function PriceChart({
  name,
  cost,
  terms,
  base,
}: {
  name: string;
  cost: number;
  terms: Terms;
  /** The item's default stock. */
  base: number;
}) {
  const curve = priceCurve(cost, terms, base);
  const end = curve[curve.length - 1].stock;
  const range = { min: Math.min(...curve.map((p) => p.sell)), max: Math.max(...curve.map((p) => p.buy)) };

  const asPoints = (pick: (p: (typeof curve)[number]) => number): Point[] =>
    curve.map((p) => ({ at: String(p.stock), value: pick(p) }));
  const buy = chartPath(asPoints((p) => p.buy), WIDTH, HEIGHT, 1, range)!;
  const sell = chartPath(asPoints((p) => p.sell), WIDTH, HEIGHT, 1, range)!;
  const markerX = (base / end) * WIDTH;

  const readings: Reading[] = curve.map((p, index) => ({
    y: buy.ys[index],
    label: `${formatNumber(p.stock)} in stock: you pay ${formatNumber(p.buy)} gp`,
    when: `the shop pays ${formatNumber(p.sell)} gp`,
  }));

  const marks = keyStocks(terms, base);

  return (
    <CrosshairProvider>
      <div className={styles.chart}>
        <div className={styles.chartTitle}>{name}: price by stock</div>
        <ChartCrosshair readings={readings} height={HEIGHT}>
          <svg
            className={styles.chartCanvas}
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            preserveAspectRatio="none"
            role="img"
            aria-label={`${name}: you pay ${formatNumber(buyPrice(cost, terms, 0, base))} gp when the shop is empty, ${formatNumber(
              buyPrice(cost, terms, base, base),
            )} gp at its default stock of ${formatNumber(base)}, and ${formatNumber(
              buyPrice(cost, terms, end, base),
            )} gp at ${formatNumber(end)}.`}
          >
            <line className={shop.marker} x1={markerX} x2={markerX} y1={0} y2={HEIGHT} />
            <path className={`${styles.line} ${styles.lblue}`} d={sell.path} />
            <path className={`${styles.line} ${styles.yellow}`} d={buy.path} />
          </svg>
        </ChartCrosshair>

        {/* Each end of the line, under it: what you pay with the shop empty
            on the left and at the last stock drawn on the right. The census's
            "low · high" pairing reads wrongly here, where the price falls. */}
        <div className={styles.chartScale}>
          <span>0 in stock: you pay {formatNumber(curve[0].buy)} gp</span>
          <span>
            {formatNumber(end)} in stock: {formatNumber(curve[curve.length - 1].buy)} gp
          </span>
        </div>

        <div className={styles.key}>
          <span>
            <span className={`${styles.keyLine} ${styles.yellow}`} /> you pay
          </span>
          <span>
            <span className={`${styles.keyLine} ${styles.lblue}`} /> the shop pays you
          </span>
          <span>
            <span className={`${styles.keyLine} ${shop.keyMarker}`} /> default stock ({formatNumber(base)})
          </span>
        </div>
      </div>

      <div className={`${styles.scroll} ${shop.words}`}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>In stock</th>
              {marks.map((stock) => (
                <th key={stock} className={styles.figure}>
                  {formatNumber(stock)}
                  {stock === base ? "*" : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>You pay</td>
              {marks.map((stock) => (
                <td key={stock} className={styles.figure}>
                  {formatNumber(buyPrice(cost, terms, stock, base))}
                </td>
              ))}
            </tr>
            <tr>
              <td>Shop pays</td>
              {marks.map((stock) => (
                <td key={stock} className={styles.figure}>
                  {formatNumber(sellPrice(cost, terms, stock, base))}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className={shop.dim}>
        * default stock. You cannot buy at 0: the price at 0 is where the curve starts, and the last one you can buy is at 1.
      </p>
    </CrosshairProvider>
  );
}
