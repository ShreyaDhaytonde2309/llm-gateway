import { useState, type ReactNode } from 'react';

export interface TableData {
  head: string[];
  rows: string[][];
}

interface Props {
  title: string;
  subtitle: string;
  legend?: ReactNode;
  table: TableData;
  children: ReactNode;
}

export function ChartCard({ title, subtitle, legend, table, children }: Props) {
  const [showTable, setShowTable] = useState(false);

  return (
    <section className="card">
      <header className="card-header">
        <div>
          <h2>{title}</h2>
          <p className="muted">{subtitle}</p>
        </div>
        <div className="card-actions">
          {legend}
          <button
            type="button"
            className="button small"
            aria-pressed={showTable}
            onClick={() => {
              setShowTable((previous) => !previous);
            }}
          >
            {showTable ? 'Show chart' : 'Show table'}
          </button>
        </div>
      </header>
      {showTable ? (
        <div className="table-scroll">
          <table>
            <caption className="visually-hidden">{title}</caption>
            <thead>
              <tr>
                {table.head.map((heading, index) => (
                  <th key={heading} scope="col" className={index === 0 ? undefined : 'number'}>
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row) => (
                <tr key={row[0]}>
                  {row.map((cell, index) => (
                    <td key={table.head[index]} className={index === 0 ? undefined : 'number'}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </section>
  );
}
