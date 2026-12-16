const SKIP_DIRECTIVES = new Set(['no-cache', 'no-store']);

export function wantsFreshResponse(header: string | undefined): boolean {
  if (header === undefined) {
    return false;
  }

  return header.split(',').some((directive) => SKIP_DIRECTIVES.has(directive.trim().toLowerCase()));
}
