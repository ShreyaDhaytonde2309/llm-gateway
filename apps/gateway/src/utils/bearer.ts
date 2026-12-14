const BEARER_PATTERN = /^Bearer\s+(\S+)$/i;

export function readBearerToken(header: string | undefined): string | undefined {
  if (header === undefined) {
    return undefined;
  }

  return BEARER_PATTERN.exec(header)?.[1];
}
