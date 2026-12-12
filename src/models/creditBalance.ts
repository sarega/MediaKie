export function creditShortfall(provider:unknown, estimate:unknown, balance:unknown):number|null {
  if (provider !== 'kie' || typeof estimate !== 'number' || !Number.isFinite(estimate) || estimate < 0) return null;
  if (typeof balance !== 'number' && (typeof balance !== 'string' || !balance.trim())) return null;
  const available = Number(balance);
  if (!Number.isFinite(available) || available < 0) return null;
  const difference = Number((estimate-available).toFixed(6));
  return difference > 0 ? difference : null;
}
