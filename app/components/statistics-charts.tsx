import styles from "./statistics-charts.module.css";

type Statistics = {
  balance: number;
  spent: number;
  earned: number;
  loads: number;
  incoming: number;
  outgoing: number;
};
type Bar = { label: string; value: number; color: string };
const number = new Intl.NumberFormat("en-US");

function BarChart({
  title,
  unit,
  bars,
}: {
  title: string;
  unit: string;
  bars: Bar[];
}) {
  const maximum = Math.max(1, ...bars.map((bar) => Math.abs(bar.value)));
  const hasNegative = bars.some((bar) => bar.value < 0);
  const empty = bars.every((bar) => bar.value === 0);
  return (
    <figure className={styles.chart}>
      <figcaption className={styles.caption}>
        <strong>{title}</strong>
        <span>{unit}</span>
      </figcaption>
      <ul className={styles.bars}>
        {bars.map((bar) => (
          <li key={bar.label}>
            <div className={styles.label}>
              <span>{bar.label}</span>
              <strong>{number.format(bar.value)}</strong>
            </div>
            <div className={styles.track} aria-hidden="true">
              {hasNegative && <span className={styles.zero} />}
              <span
                className={styles.bar}
                style={{
                  background: bar.color,
                  width: `${(Math.abs(bar.value) / maximum) * (hasNegative ? 50 : 100)}%`,
                  left: hasNegative
                    ? `${bar.value < 0 ? 50 - (Math.abs(bar.value) / maximum) * 50 : 50}%`
                    : 0,
                }}
              />
            </div>
          </li>
        ))}
      </ul>
      {!empty && (
        <div className={styles.axis} aria-hidden="true">
          <span>{hasNegative ? number.format(-maximum) : "0"}</span>
          <span>{hasNegative ? "0" : number.format(maximum / 2)}</span>
          <span>{number.format(maximum)}</span>
        </div>
      )}
      {empty && <p className={styles.note}>No activity recorded yet.</p>}
    </figure>
  );
}

export function ActivityCharts({ data }: { data: Statistics }) {
  return (
    <div className={styles.grid}>
      <BarChart
        title="Counted clicks"
        unit="All time · clicks"
        bars={[
          {
            label: "Incoming to your products",
            value: data.incoming,
            color: "#4563d6",
          },
          {
            label: "Outgoing from your store",
            value: data.outgoing,
            color: "#138776",
          },
        ]}
      />
      <BarChart
        title="Advertising block loads"
        unit="All time · requests"
        bars={[
          {
            label: "Block loads on your store",
            value: data.loads,
            color: "#8561c5",
          },
        ]}
      />
    </div>
  );
}

export function CreditChart({ data }: { data: Statistics }) {
  return (
    <BarChart
      title="Credit overview"
      unit="All time · credits"
      bars={[
        { label: "Current balance", value: data.balance, color: "#4563d6" },
        { label: "Spent", value: data.spent, color: "#b85c16" },
        {
          label: "Earned from partner clicks",
          value: data.earned,
          color: "#138776",
        },
      ]}
    />
  );
}

type CreditOperation = {
  id: string;
  amount: number;
  operation: { createdAt: string | Date; reason: string };
};

export function CreditOperationsChart({
  operations,
}: {
  operations: CreditOperation[];
}) {
  if (!operations.length)
    return <s-paragraph>No credit operations yet.</s-paragraph>;
  const entries = [...operations].reverse();
  const maximum = Math.max(
    1,
    ...entries.map((entry) => Math.abs(entry.amount)),
  );
  return (
    <figure className={styles.chart}>
      <figcaption className={styles.caption}>
        <strong>Credit changes</strong>
        <span>Last {entries.length} operations · oldest to newest</span>
      </figcaption>
      <p className={styles.note}>
        Above zero: credits added. Below zero: credits spent. Select a bar for
        details.
      </p>
      <div className={styles.history}>
        <span className={styles.baseline} aria-hidden="true">
          0
        </span>
        {entries.map((entry) => {
          const description = `${new Date(entry.operation.createdAt).toISOString()} · ${entry.amount > 0 ? "+" : ""}${number.format(entry.amount)} credits · ${entry.operation.reason}`;
          return (
            <button
              type="button"
              className={styles.operation}
              key={entry.id}
              aria-label={description}
            >
              <span
                aria-hidden="true"
                className={styles.operationBar}
                style={{
                  height: `${(Math.abs(entry.amount) / maximum) * 44}%`,
                  top: entry.amount < 0 ? "50%" : undefined,
                  bottom: entry.amount >= 0 ? "50%" : undefined,
                  background: entry.amount < 0 ? "#b85c16" : "#138776",
                }}
              />
              <span className={styles.tooltip}>{description}</span>
            </button>
          );
        })}
      </div>
      <div className={styles.axis}>
        <span>
          {new Date(entries[0].operation.createdAt).toISOString().slice(0, 10)}
        </span>
        <span>Scale: ±{number.format(maximum)} credits</span>
        <span>
          {new Date(entries[entries.length - 1].operation.createdAt)
            .toISOString()
            .slice(0, 10)}
        </span>
      </div>
      <details className={styles.details}>
        <summary>View exact operation details (UTC)</summary>
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Date (UTC)</th>
                <th scope="col">Credits</th>
                <th scope="col">Reason</th>
              </tr>
            </thead>
            <tbody>
              {operations.map((entry) => (
                <tr key={entry.id}>
                  <td>{new Date(entry.operation.createdAt).toISOString()}</td>
                  <td>
                    {entry.amount > 0 ? "+" : ""}
                    {number.format(entry.amount)}
                  </td>
                  <td>{entry.operation.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
