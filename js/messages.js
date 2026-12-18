import { encodePayload } from './codec.js';
import { normalizePhone } from './phone.js';

/** The phone a participant's result is delivered to (kids may use a guardian's). */
export function resolveDeliveryPhone(state, participant) {
  const code = state.event.countryCode;
  if (participant.kind === 'kid' && participant.guardianId) {
    const guardian = state.participants.find((p) => p.id === participant.guardianId);
    return guardian ? normalizePhone(guardian.phone ?? '', code) : null;
  }
  return normalizePhone(participant.phone ?? '', code);
}

export function formatDate(iso) {
  if (!iso) return '';
  const date = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function revealUrl(baseUrl, payload) {
  return `${new URL('reveal.html', baseUrl).href}#${encodePayload(payload)}`;
}

/**
 * Groups the results by delivery phone so each number gets a single WhatsApp
 * message, with one reveal link per participant it is responsible for.
 * The message text never contains a receiver's name.
 */
export function buildDeliveries(state, assignments, baseUrl) {
  const byId = new Map(state.participants.map((p) => [p.id, p]));
  const { event } = state;
  const groups = new Map();

  for (const { giverId, receiverId } of assignments) {
    const giver = byId.get(giverId);
    const receiver = byId.get(receiverId);
    const phone = resolveDeliveryPhone(state, giver);
    if (!giver || !receiver || !phone) continue;
    if (!groups.has(phone)) groups.set(phone, { phone, giverIds: [], links: [] });
    const link = revealUrl(baseUrl, {
      g: giver.name,
      r: receiver.name,
      // Event name, budget and date already travel in the WhatsApp text.
      h: receiver.description?.trim() || undefined,
    });
    const group = groups.get(phone);
    group.giverIds.push(giverId);
    group.links.push({ giver, link });
  }

  return [...groups.values()].map((group) => {
    const owner = group.links.find((l) => l.giver.kind !== 'kid')?.giver ?? group.links[0].giver;
    const text = composeMessage(event, owner, group.links);
    return {
      ...group,
      ownerName: owner.name,
      names: group.links.map((l) => l.giver.name),
      text,
      waUrl: `https://wa.me/${group.phone}?text=${encodeURIComponent(text)}`,
    };
  });
}

function composeMessage(event, owner, links) {
  const lines = [`🎄 ¡Hola, ${owner.name}!`, '', `Ya se hizo el sorteo del *${event.name || 'Amigo Secreto'}* 🎁`, ''];

  for (const { giver, link } of links) {
    const isOwner = giver.id === owner.id;
    lines.push(isOwner ? '👉 Descubre a quién le regalas:' : `🧒 Resultado de *${giver.name}* (eres su responsable):`);
    lines.push(link, '');
  }

  if (event.budget) lines.push(`💰 Presupuesto: ${event.budget}`);
  if (event.date) lines.push(`📅 Intercambio: ${formatDate(event.date)}`);
  if (event.note) lines.push(`📝 ${event.note}`);
  lines.push('', '🤫 ¡Shhh! Es secreto. No se lo cuentes a nadie.');
  return lines.join('\n');
}
