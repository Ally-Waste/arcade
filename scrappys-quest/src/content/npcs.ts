import type { Character, ClassId, NpcRole } from '../engine/types';
import { QUESTS, type QuestDef } from './zones';

export interface Line {
  text: string;
  // Only said once this job is done, or only while it isn't.
  after?: string;
  before?: string;
}

export interface NpcDef {
  role: NpcRole;
  art: string;
  name: string;
  title: string;
  greeting: string;
  gossip: Line[];
  trade?: 'gear' | 'drinks';
}

export const NPCS: Record<NpcRole, NpcDef> = {
  sdm: {
    role: 'sdm',
    art: 'npcs/dispatcher',
    name: 'Dot',
    title: 'SDM',
    greeting: 'Morning! Grab a coffee in the Kitchen, then come see me about the route.',
    gossip: [
      { text: 'Every route starts at the east gate. Every route ends with a clean curb.' },
      { text: "Lost? Tab opens your map. The yellow dots are the ways out of each place.", before: 'q1' },
      { text: "Bags at Maple Court have started walking on their own. Swing first, ask questions later.", before: 'q1' },
      { text: 'The residents at Maple Court left a thank-you card. It says "less shouty dumpster, please." So, mission accomplished.', after: 'q1' },
      { text: "Champion trash glows blue and hits harder. It also drops better gear. Funny how that works.", after: 'q1' },
      { text: 'If your pockets fill up, Buck at Fleet & Safety will buy what you don\'t need.' },
      { text: 'A dispatch radio calls a ride back to HQ. The ride waits for you, too.' },
    ],
  },
  rm: {
    role: 'rm',
    art: 'npcs/regionalManager',
    name: 'Rory',
    title: 'RM',
    greeting: 'There you are. I just pulled the numbers, and the region needs you.',
    gossip: [
      { text: 'Good routes are boring routes. Let\'s make every route boring.' },
      { text: 'Oak Hollow had a bulk pickup that turned into a standoff. With a couch.', before: 'q2' },
      { text: 'The Chute Tunnels run under three buildings. Things down there get… big.', before: 'q3' },
      { text: 'The chutes are flowing and the property managers are happy. That\'s a great week.', after: 'q3' },
      { text: "Pinecone Point says their fridge is \"roaring.\" Pack drinks. Lots of them.", before: 'q4', after: 'q3' },
      { text: 'Spend your skill points. A point in the bank never cleaned up anything.' },
    ],
  },
  dm: {
    role: 'dm',
    art: 'npcs/districtManager',
    name: 'Dale',
    title: 'DM',
    greeting: 'Hey, hey! Pull up a crate. How\'s the district treating you?',
    gossip: [
      { text: 'I started on the back of a truck, same as you. Wear the boots. Trust me on the boots.' },
      { text: 'Safety first is not a slogan. It\'s a schedule.' },
      { text: "Something at the Compactor Yard has been hogging the whole district. We'll get to it.", before: 'q5' },
      { text: 'The Compactor King. A crown! On a compactor! I\'ve seen everything now.', after: 'q5' },
      { text: 'Overtime pays better, and the trash fights harder. That\'s the deal.', after: 'q5' },
      { text: 'Light up every dispatch beacon and you can be anywhere in the district in a minute.', before: 'q6' },
    ],
  },
  fleet: {
    role: 'fleet',
    art: 'npcs/fleetSafety',
    name: 'Buck',
    title: 'Fleet & Safety',
    greeting: 'Hard hats, vests, boots, gloves, tools. If it keeps you safe, I stock it.',
    trade: 'gear',
    gossip: [
      { text: 'Steel toes are heavy. Composite toes are light. Both beat canvas, I promise.' },
      { text: 'I get new stock every time you come back to HQ. Check in often.' },
      { text: 'Hi-vis is not a fashion choice. Okay, it\'s a little bit of a fashion choice.' },
      { text: 'Too much in your pockets? I\'ll buy it. Fair prices, mostly.' },
    ],
  },
  kitchen: {
    role: 'kitchen',
    art: 'npcs/hqAttendant',
    name: 'Hazel',
    title: 'Kitchen',
    greeting: 'Stay hydrated out there! Water, coffee, sports drinks, and radios.',
    trade: 'drinks',
    gossip: [
      { text: 'Water brings your Pep back. Coffee brings your Hustle back. Sports drinks do a bit of both.' },
      { text: 'Your belt has a spot for each: 1 water, 2 coffee, 3 sports drink, 4 your radio. No need to stop.' },
      { text: 'Always carry a radio. Always. I have watched too many squirrels walk back.' },
    ],
  },
};

// Valets work for the DM and Techs for the SDM, so the one who isn't your manager is another RM to you.
const OTHER_MANAGER: Record<ClassId, NpcRole> = { valet: 'sdm', tech: 'dm' };

export function titleFor(role: NpcRole, classId: ClassId): string {
  return OTHER_MANAGER[classId] === role ? NPCS.rm.title : NPCS[role].title;
}

export function linesFor(def: NpcDef, c: Character): string[] {
  const done = (id: string) => c.quests[id] === 'done';
  return def.gossip.filter((l) => (!l.after || done(l.after)) && (!l.before || !done(l.before))).map((l) => l.text);
}

// Jobs this townsperson has news about: new ones to offer, and finished ones to thank you for.
export function newsFor(role: NpcRole, c: Character): { brief: QuestDef[]; thanks: QuestDef[] } {
  const mine = QUESTS.filter((q) => q.giver === role);
  return {
    brief: mine.filter((q) => c.quests[q.id] === 'offered'),
    thanks: mine.filter((q) => c.quests[q.id] === 'done' && !c.heard.includes(`${q.id}:done`)),
  };
}

// The mark over a townsperson's head: a job on offer, or a thank-you waiting.
export function markFor(role: NpcRole, c: Character): '!' | '?' | null {
  const news = newsFor(role, c);
  return news.thanks.length ? '?' : news.brief.length ? '!' : null;
}
