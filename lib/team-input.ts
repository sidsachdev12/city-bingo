export class TeamInputError extends Error {}

export function parseTeamNames(input: unknown): [string, string] {
  if (!input || typeof input !== 'object' || !('names' in input)
      || !Array.isArray(input.names) || input.names.length !== 2
      || input.names.some((name: unknown) => typeof name !== 'string')) {
    throw new TeamInputError('Enter a name for each team.');
  }
  const names = input.names.map((name: string) => name.trim());
  if (names.some((name) => name.length < 1 || name.length > 40)) {
    throw new TeamInputError('Each team name must be between 1 and 40 characters.');
  }
  if (names[0] === names[1]) {
    throw new TeamInputError('Give the two teams different names.');
  }
  return [names[0], names[1]];
}

export function isTeamToken(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
