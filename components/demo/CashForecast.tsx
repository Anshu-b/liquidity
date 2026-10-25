/**
 * @module
 * Schematic checking chart.
 * Points are anchors from the screen model. The component only maps them onto
 * pixels. It does not invent intermediate balances.
 */
import { formatUsd, cents } from "@/lib/contracts";
import { panelClass, eyebrowClass } from "@/components/demo/chrome";
import type { ForecastModel } from "@/components/demo/view-model/types";

/**
 * Forecast lanes with a floor line and a text table for assistive tech.
 *
 * @param props - The forecast slice of the screen model.
 * @returns An SVG plus a data table.
 * Side effects: none.
 */
export function CashForecast({ forecast }: { forecast: ForecastModel }) {
  const width = 640;
  const height = 228;
  const pad = { left: 72, right: 16, top: 18, bottom: 32 };
  const points = forecast.series.flatMap((series) => series.points);
  const maxCents = Math.max(forecast.floorCents, ...points.map((point) => point.checkingCents), 1);
  const dates = points.map((point) => Date.parse(`${point.date}T00:00:00Z`));
  const minDate = Math.min(...dates);
  const maxDate = Math.max(...dates);
  const innerWidth = width - pad.left - pad.right;
  const innerHeight = height - pad.top - pad.bottom;

  const xFor = (date: string) => {
    const time = Date.parse(`${date}T00:00:00Z`);
    const span = Math.max(maxDate - minDate, 1);
    return pad.left + ((time - minDate) / span) * innerWidth;
  };
  const yFor = (amount: number) => pad.top + (1 - amount / maxCents) * innerHeight;

  return (
    <section className={`${panelClass} p-4 sm:p-5`} aria-labelledby="forecast-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="forecast-heading" className="text-base font-semibold text-ink">
          Cash forecast · checking
        </h3>
        <p className={eyebrowClass}>{forecast.caption}</p>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby="forecast-heading"
        className="mt-3 w-full"
      >
        <title>Checking anchors versus the floor</title>
        {[0, forecast.floorCents, maxCents].map((tick) => (
          <g key={tick}>
            <line
              x1={pad.left}
              x2={width - pad.right}
              y1={yFor(tick)}
              y2={yFor(tick)}
              className={tick === forecast.floorCents ? "stroke-copper" : "stroke-line"}
              strokeDasharray={tick === forecast.floorCents ? "4 4" : undefined}
              strokeWidth="1"
            />
            <text
              x={pad.left - 8}
              y={yFor(tick) + 4}
              textAnchor="end"
              className="fill-muted text-[11px]"
            >
              {formatUsd(cents(tick))}
            </text>
          </g>
        ))}
        {forecast.series.map((series) => {
          const path = series.points
            .map(
              (point, index) =>
                `${index === 0 ? "M" : "L"} ${xFor(point.date)} ${yFor(point.checkingCents)}`,
            )
            .join(" ");
          return (
            <g key={series.id}>
              <path
                d={path}
                fill="none"
                strokeWidth="2"
                strokeDasharray={series.dashed ? "5 4" : undefined}
                className={series.dashed ? "stroke-ink/50" : "stroke-forest"}
              />
              {series.points.map((point) => (
                <circle
                  key={`${series.id}-${point.date}-${point.label}`}
                  cx={xFor(point.date)}
                  cy={yFor(point.checkingCents)}
                  r="3.5"
                  className={series.dashed ? "fill-canvas stroke-ink" : "fill-forest stroke-canvas"}
                  strokeWidth="1.5"
                />
              ))}
            </g>
          );
        })}
      </svg>
      <ul className="mt-2 flex flex-wrap gap-4 text-xs text-muted">
        {forecast.series.map((series) => (
          <li key={series.id} className="inline-flex items-center gap-2">
            <span
              className={`h-0.5 w-6 ${series.dashed ? "bg-ink/40" : "bg-forest"}`}
              aria-hidden="true"
            />
            {series.label}
          </li>
        ))}
        <li className="inline-flex items-center gap-2">
          <span className="h-0.5 w-6 bg-copper" aria-hidden="true" />
          {forecast.floorLabel}
        </li>
      </ul>
      <p className="mt-3 text-sm leading-relaxed text-muted">{forecast.caption}</p>
      {forecast.breachTitle ? (
        <div className="mt-3 rounded-xl border border-copper/40 bg-copper/10 px-3 py-2">
          <p className="text-sm font-medium text-ink">{forecast.breachTitle}</p>
          <p className="mt-1 text-sm text-muted">{forecast.breachBody}</p>
        </div>
      ) : null}
      <table className="mt-4 w-full text-left text-sm">
        <caption className="sr-only">Checking anchors by lane</caption>
        <thead>
          <tr className="text-muted">
            <th className="py-1 font-medium">Lane</th>
            <th className="py-1 font-medium">Date</th>
            <th className="py-1 font-medium">Event</th>
            <th className="py-1 text-right font-medium">Checking</th>
          </tr>
        </thead>
        <tbody>
          {forecast.series.flatMap((series) =>
            series.points.map((point) => (
              <tr
                key={`${series.id}-${point.date}-${point.label}`}
                className="border-t border-line"
              >
                <td className="py-1.5 pr-3">{series.label}</td>
                <td className="py-1.5 pr-3 tabular-nums">{point.dateLabel}</td>
                <td className="py-1.5 pr-3">{point.label}</td>
                <td className="py-1.5 text-right font-mono tabular-nums">
                  {formatUsd(cents(point.checkingCents))}
                </td>
              </tr>
            )),
          )}
        </tbody>
      </table>
    </section>
  );
}
