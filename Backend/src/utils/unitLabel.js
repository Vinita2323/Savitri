/** A unit that is only a number ("20", "1 10") is a data-entry slip, not a unit: show none rather than "1 20". */
export const unitLabel = (value) => { const u = String(value ?? '').trim(); return /^[\d.\s]*$/.test(u) ? '' : u; };
