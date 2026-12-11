const DEFAULT_PORT = 3000;

function readPort(value: string | undefined): number {
  const port = Number(value ?? DEFAULT_PORT);

  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid PORT: ${String(value)}`);
  }

  return port;
}

export const env = {
  port: readPort(process.env.PORT),
} as const;
