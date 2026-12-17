import type { ReactNode } from 'react';

export interface Column<T> {
  header: string;
  numeric?: boolean;
  cell: (row: T) => ReactNode;
}

interface Props<T> {
  title: string;
  subtitle: string;
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
}

export function ShareBar({ share }: { share: number }) {
  return (
    <span className="share">
      <span className="share-track">
        <span className="share-fill" style={{ width: `${String(Math.max(share * 100, 1))}%` }} />
      </span>
      <span className="share-text">{(share * 100).toFixed(1)}%</span>
    </span>
  );
}

export function BreakdownTable<T>({ title, subtitle, rows, columns, rowKey }: Props<T>) {
  return (
    <section className="card">
      <header className="card-header">
        <div>
          <h2>{title}</h2>
          <p className="muted">{subtitle}</p>
        </div>
      </header>
      <div className="table-scroll">
        <table>
          <caption className="visually-hidden">{title}</caption>
          <thead>
            <tr>
              {columns.map((column) => (
                <th
                  key={column.header}
                  scope="col"
                  className={column.numeric === true ? 'number' : undefined}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)}>
                {columns.map((column) => (
                  <td
                    key={column.header}
                    className={column.numeric === true ? 'number' : undefined}
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
