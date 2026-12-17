/**
 * Secret Santa draw with family constraints.
 *
 * Rules:
 *  - Every participant gives exactly one gift and receives exactly one gift.
 *  - Nobody draws themselves.
 *  - Nobody draws a member of their own family.
 *
 * A valid draw exists iff there are at least two families and no family is
 * larger than everyone else combined (Hall's condition for this bipartite graph).
 */

export class DrawError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'DrawError';
    this.code = code;
    Object.assign(this, details);
  }
}

/** Uniform float in [0, 1) from the Web Crypto API (browser and Node 19+). */
export function secureRandom() {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] / 4294967296;
}

function shuffle(items, random) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function familySizes(participants) {
  const sizes = new Map();
  for (const p of participants) sizes.set(p.familyId, (sizes.get(p.familyId) ?? 0) + 1);
  return sizes;
}

/**
 * @param {{id: string, familyId: string}[]} participants
 * @returns {{ok: true} | {ok: false, code: string, familyId?: string, missing?: number}}
 */
export function checkFeasibility(participants) {
  if (participants.length < 2) return { ok: false, code: 'TOO_FEW' };
  const sizes = familySizes(participants);
  if (sizes.size < 2) return { ok: false, code: 'ONE_FAMILY' };

  let [largestId, largest] = [null, 0];
  for (const [id, size] of sizes) if (size > largest) [largestId, largest] = [id, size];
  const others = participants.length - largest;
  if (largest > others) {
    return { ok: false, code: 'INFEASIBLE', familyId: largestId, missing: largest - others };
  }
  return { ok: true };
}

const MESSAGES = {
  TOO_FEW: 'At least two participants are required.',
  ONE_FAMILY: 'At least two families are required.',
  INFEASIBLE: 'One family is larger than all the other families combined.',
};

/**
 * Randomized depth-first search. Givers from the largest families go first
 * (they have the fewest options); ties and candidate order are shuffled with a
 * cryptographically secure source, so every run is unpredictable.
 *
 * @param {{id: string, familyId: string}[]} participants
 * @param {{random?: () => number}} [options]
 * @returns {{giverId: string, receiverId: string}[]}
 */
export function drawAssignments(participants, { random = secureRandom } = {}) {
  const feasibility = checkFeasibility(participants);
  if (!feasibility.ok) {
    const { code, ...details } = feasibility;
    throw new DrawError(code, MESSAGES[code], details);
  }

  const sizes = familySizes(participants);
  const givers = shuffle(participants, random).sort(
    (a, b) => sizes.get(b.familyId) - sizes.get(a.familyId),
  );
  const taken = new Set();
  const result = [];
  let steps = 0;

  const search = (index) => {
    if (index === givers.length) return true;
    if (++steps > 1_000_000) throw new DrawError('TIMEOUT', 'The draw took too long.');
    const giver = givers[index];
    const candidates = shuffle(
      participants.filter((p) => !taken.has(p.id) && p.familyId !== giver.familyId),
      random,
    );
    for (const receiver of candidates) {
      taken.add(receiver.id);
      result.push({ giverId: giver.id, receiverId: receiver.id });
      if (search(index + 1)) return true;
      result.pop();
      taken.delete(receiver.id);
    }
    return false;
  };

  if (!search(0)) throw new DrawError('INFEASIBLE', MESSAGES.INFEASIBLE);
  return result;
}
