/** R022. Exertion at 0 kills only a character who is already Dying. */
export function exertionAtZeroKills(dying: boolean | undefined, current: number): boolean {
  return Boolean(dying) && current <= 0;
}
