// Per unit costs in rupees. Round up to a paisa only after applying markup.
export function estimate(costs: string[], markup: string): string | null {
  if (!/^\d{1,3}$/.test(markup) || costs.some(v => v && !/^\d{1,8}(\.\d{1,2})?$/.test(v))) return null;
  const total = costs.reduce((sum, value) => sum + Math.round(Number(value) * 100), 0);
  const price = Math.ceil(total * (100 + Number(markup)) / 100);
  return price > 0 && price <= 9999999999 ? (price / 100).toFixed(2) : null;
}
