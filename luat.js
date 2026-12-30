// The count of bao/verdict.py for the reader's own limits, from numbers baked by build_map.py.
// `law` is data/luat.json, `place` is data/<example>/luat/<province>.json. check_luat.py holds it to the Python.
//
// A place holds, for each member and each step that is counted:
//   [strongest wind, nearest pass of a centre or null, wind, km, wind, km, ...]
// where the pairs are the province's points that can ever have storm wind. The winds are single
// precision numbers written short: Math.fround gives back the number Python compares.

// What Python's float() accepts; anything else is not a number.
const NUMBER = /^[+-]?(\d(_?\d)*(\.(\d(_?\d)*)?)?|\.\d(_?\d)*)(e[+-]?\d(_?\d)*)?$/i;
const float = (text) => (NUMBER.test(text.trim()) ? Number(text.trim().replaceAll('_', '')) : NaN);

// The smallest count that is `share` of the members, in exact decimals (the shares are 0.02 to 1).
function needed(members, share) {
  const [whole, part = ''] = String(share).split('.');
  const ten = 10n ** BigInt(part.length);
  return Number((BigInt(whole + part) * BigInt(members) + ten - 1n) / ten);
}
const reaches = (n, members, share) => n >= needed(members, share);

function read(law, query) {
  const rules = { ...law.ours };
  for (const [name, [rule, low, high]] of Object.entries(law.limits)) {
    const asked = query.getAll(name).at(-1);
    if (asked === undefined) continue;
    const value = float(asked);
    if (!(value >= low && value <= high)) return { detail: law.messages[name] };
    rules[rule] = value;
  }
  return rules.many < rules.some ? { detail: law.messages.nhieu } : { rules };
}

const check = (id, pass, count = null, members = null, need = null) => ({ id, count, members, need, pass });
const some = (row, steps) => steps.some((k) => row[k]);
const holders = (table, steps) => table.flatMap((row, m) => (some(row, steps) ? [m] : []));

function count(law, place, rules) {
  const { headlines } = law;
  const say = (state, D) => headlines[state].replace('{P}', place.name).replace('{D}', D);
  if (place.fixed) {
    const { state, trace } = place.fixed;
    return { ...place.fixed, state, trace, headline: say(state), counted: [] };
  }
  const members = place.cells.length;
  const { first, later, days } = place;
  const near = (cell, level) => {
    for (let i = 2; i < cell.length; i += 2) if (Math.fround(cell[i]) >= level && cell[i + 1] <= rules.near_km) return true;
    return false;
  };
  const table = (f) => place.cells.map((row) => row.map(f));
  const storm6 = table((c) => near(c, rules.level6));
  const storm8 = table((c) => near(c, law.level8));
  const passes = table((c) => c.length > 1 && c[1] !== null && c[1] <= rules.pass_km);
  const windy = table((c) => Math.fround(c[0]) >= rules.level6);

  const n6 = holders(storm6, first).length;
  const n8 = holders(storm8, first).length;
  const nc = holders(passes, first).length;
  const n = Math.max(n6, nc);
  const after = holders(passes, later).length > holders(storm6, later).length ? passes : storm6;
  const laterN = holders(after, later).length;
  const nWindy = holders(windy, first).length;

  const trace = [check('down', false), check('stale', false)];
  const passesWith = (state, got, share, anyway = false) => {
    const need = needed(members, share);
    trace.push(check(state, anyway || got >= need, got, members, need));
    return trace.at(-1).pass;
  };
  let state = 'quiet';
  if (passesWith('likely', n, rules.many)) state = 'likely';
  else if (passesWith('possible', n, rules.some)) state = 'possible';
  else if (passesWith('early', laterN, rules.some)) state = 'early';
  else if (passesWith('far', place.having, rules.some, place.mean)) state = 'far';
  else if (passesWith('windy', nWindy, rules.many)) state = 'windy';
  else trace.push(check('quiet', true));

  let counted;
  if (state === 'early') counted = holders(after, later);
  else if (state === 'windy') counted = holders(windy, first);
  else if (n6 >= nc) counted = holders(storm6, first);
  else counted = storm6.flatMap((row, m) => (some(passes[m], first) && first.some((k) => row[k] || passes[m][k]) ? [m] : []));

  let D;
  if (state === 'early') {
    const hits = days.map((steps) => holders(table2(storm6, passes), steps).length);
    let marked = hits.findIndex((c) => reaches(c, members, rules.some));
    if (marked < 0) { const top = hits.indexOf(Math.max(...hits)); if (hits[top] > 0) marked = top; }
    D = marked < 0 ? 3 + days.length : 3 + marked;
  }
  return {
    state, headline: say(state, D), n, members, n6, n8, nc, nLater: laterN, nWindy,
    stormPresent: reaches(place.having, members, rules.some) || place.mean, stormInMean: place.mean, counted, trace,
  };
}
const table2 = (a, b) => a.map((row, m) => row.map((x, k) => x || b[m][k]));

// [status, body] of GET /api/hau-truong/luat
export function recount(law, place, query) {
  const { rules, detail } = read(law, query);
  if (detail) return [422, { detail }];
  const mine = count(law, place, rules);
  const our = count(law, place, law.ours);
  const asKept = (r) => Object.fromEntries(Object.values(law.limits).map(([rule]) => [rule, r[rule]]));
  return [200, {
    run: place.run, ours: asKept(law.ours), rules: asKept(rules), ...mine,
    sameAsOurs: Object.values(law.limits).every(([rule]) => rules[rule] === law.ours[rule]),
    our: { state: our.state, headline: our.headline, n: our.n },
  }];
}
