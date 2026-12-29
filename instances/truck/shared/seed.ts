import type { ArtKind, SequenceStep } from "./types";

export interface SeedRole {
  name: string;
  description: string;
  mission: string;
  instruction?: string;
  artKind?: ArtKind;
  /** bundled graphic key from shared/graphics.ts */
  graphic?: string;
  drawHeightMm?: number;
  stampArea?: boolean;
  fieldLabel?: string;
}

export interface SeedExperience {
  id: string;
  name: string;
  description: string;
  icon: string;
  setup: string;
  props: string;
  music: string;
  opening: string;
  closing: string;
  sequence: SequenceStep[];
  notes: string;
  roles: SeedRole[];
}

const DJ: SeedExperience = {
  id: "exp-dj",
  name: "DJ",
  description: "Music and secret dance-floor missions. Secret missions turn a short music set into playful dance-floor chaos.",
  icon: "music",
  setup: "Speaker, volunteer DJ or playlist operator, room to move. No guest needs DJ knowledge.",
  props: "Speaker, playlist",
  music: "Start easy and familiar. Keep one cheerful finale track ready.",
  opening: "Your receipt has assigned you a musical responsibility. Begin.",
  closing: "The dance floor has completed its paperwork.",
  sequence: [
    { at: "0:00", text: "Introduce the secret dance-floor assignments. Guests keep their missions secret." },
    { at: "0:30", text: "Play music for about three minutes. Let the missions unfold." },
    { at: "3:30", text: "Cue a brief freeze." },
    { at: "4:00", text: "Finish with a cheerful track and a group pose." },
  ],
  notes: "Guests may pass on any action. Nobody has to touch anyone.",
  roles: [
    { name: "Hype Machine", description: "The one who gets the floor moving.", mission: "Get everyone moving. Invite participation with your own enthusiasm. Keep your assignment secret." },
    { name: "Genre Rebel", description: "A taste in music nobody can predict.", mission: "Ask the DJ for one surprising genre change. Give the request an absurdly convincing reason." },
    { name: "Dance Inventor", description: "Creator of moves the world has not seen.", mission: "Invent a tiny dance move. Teach it to two people without announcing your mission." },
    { name: "Rhythm Messenger", description: "Carries the beat from person to person.", mission: "Start a simple clap or tap pattern and pass it around the group." },
    { name: "Slow Motion Agent", description: "Operates at a different speed.", mission: "Move in slow motion until someone joins you. Then return to ordinary speed together." },
    { name: "Finale Director", description: "Keeper of the last beat.", mission: "Suggest a group pose for the final beat. Include everyone who wants to join." },
  ],
};

const MAGIC: SeedExperience = {
  id: "exp-magic-squares",
  name: "Magic Squares",
  description: "Slow down, trace a pattern, and discover thirty-four. A meditation on the Jain magic square (Chautisa Yantra).",
  icon: "grid",
  setup: "Supply pencils. Allow quiet observation before anyone speaks.",
  props: "Pencils",
  music: "Optional: very quiet ambient sound, or none.",
  opening: "Follow four numbers. Notice what returns.",
  closing: "Different paths. Thirty-four.",
  sequence: [
    { at: "0:00", text: "Hand out pencils. Invite guests to look at the square in silence." },
    { at: "1:00", text: "Quiet tracing: each guest follows the path on their receipt." },
    { at: "3:00", text: "Invite guests to share their paths and sums, one at a time." },
    { at: "4:30", text: "Say \"Thirty-four\" together." },
  ],
  notes:
    "Keep it contemplative, not competitive. Rows, columns, both main diagonals, corners, the centre block and adjoining 2x2 blocks all total 34; blocks can also wrap across opposite edges. Do not suggest that any four numbers total 34. Describing this as a meditation is this installation's interpretation, not a claim about the inscription's original purpose. Reference: https://www.vitraag.com/2026/09/11/jain-magic-squares-a-meditation-on-thirty-four/",
  roles: [
    { name: "Row", description: "Walks the square sideways.", mission: "Choose a row. Trace and slowly add its numbers.", artKind: "magic_square" },
    { name: "Column", description: "Walks the square downward.", mission: "Follow a column; share its sum.", artKind: "magic_square" },
    { name: "Diagonal", description: "Crosses the square corner to corner.", mission: "Trace a main diagonal and compare it with another guest's path.", artKind: "magic_square" },
    { name: "Corners", description: "Keeper of the four edges.", mission: "Circle the four corners. Add them aloud.", artKind: "magic_square" },
    { name: "Center", description: "Rests at the middle.", mission: "Circle the central four cells. Compare with the corners.", artKind: "magic_square" },
    { name: "Traveler", description: "Leaves one edge and arrives at the other.", mission: "Explore an edge-wrapping block: 14, 7, 11, 2.", artKind: "magic_square" },
  ],
};

const escher = (graphic: string, mm = 60) => ({ artKind: "asset" as ArtKind, graphic, drawHeightMm: mm });

const ESCHER: SeedExperience = {
  id: "exp-escher",
  name: "Escher",
  description: "Drawing, symmetry, tessellation, and impossible spaces. Your receipt opens a small doorway into an impossible world.",
  icon: "spiral",
  setup: "Pencils, firm drawing surfaces, one volunteer guide. The tile strip is short so the activity fits 58 mm paper.",
  props: "Pencils, firm surfaces (clipboards or books)",
  music: "Soft instrumental, or none.",
  opening: "Your receipt contains a world with questionable building regulations. Add something that belongs there.",
  closing: "Reality has accepted your amendment.",
  sequence: [
    { at: "0:00", text: "One-minute invitation: explain that every receipt is a doorway; no drawing skill needed." },
    { at: "1:00", text: "Three minutes of drawing." },
    { at: "4:00", text: "One-minute reveal, or an optional exchange: pair guests to share." },
  ],
  notes:
    "Art on these receipts is original, Escher-inspired line art, not work by M.C. Escher. Inspired by the themes at https://momath.org/escher/ (symmetry, geometry, infinity, perspective). Trading and sharing are optional. To print authentic Escher reproductions, upload them with attribution and licence/permission recorded.",
  roles: [
    { name: "Tiler", description: "Builder of patterns that repeat forever.", mission: "Give one tile a face or creature. Repeat the same shape in neighboring spaces.", ...escher("escher-tiler") },
    { name: "Stairwalker", description: "Climbs a staircase with no top.", mission: "Add a tiny traveler. Draw an arrow showing where they think they are going.", ...escher("escher-stairs") },
    { name: "Mirror", description: "Half of a creature, waiting for its other half.", mission: "Complete the other half. Give the creature one unexpected detail.", ...escher("escher-mirror") },
    { name: "Shapeshifter", description: "Never quite the same shape twice.", mission: "Continue the change through two blank panels. Let geometry become a creature.", ...escher("escher-shapeshifter") },
    { name: "Architect", description: "Designs buildings that cannot be built.", mission: "Add a doorway, a window, or a person. Explain where the doorway leads.", ...escher("escher-architect") },
    { name: "Loopkeeper", description: "Follows a ribbon that returns to itself.", mission: "Add a small explorer and trace their journey with a pencil. Trade receipts and continue a neighbor's story.", ...escher("escher-loop") },
  ],
};

const ANIMALS: SeedExperience = {
  id: "exp-animals",
  name: "Animals",
  description: "A sketch artist guesses the animal you are secretly playing.",
  icon: "paw",
  setup: "A sketch artist with paper and pens. Guests act out a personality without naming the animal.",
  props: "Paper, pens, a small table or easel",
  music: "Light and playful, low volume.",
  opening: "Your animal identity is classified. Let your behavior do the talking.",
  closing: "All identifications are provisional.",
  sequence: [
    { at: "0:00", text: "Explain secrecy: guests must never name their animal." },
    { at: "0:30", text: "Guests perform; the artist observes, asks questions and sketches for about three minutes." },
    { at: "3:30", text: "The artist reveals each guess." },
    { at: "4:15", text: "Invite guests to reveal their receipts." },
  ],
  notes: "The artist makes one quick group sketch with 4-6 labeled mini portraits; separate sketches are optional if time permits. Guests keep their receipt and can add the artist's guessed animal to it.",
  roles: [
    { name: "Raccoon", description: "Convinced everyone is hiding something.", mission: "Suspect everyone of hiding an imaginary treasure. Ask the artist whether they work for the government.", fieldLabel: "ARTIST GUESSED" },
    { name: "Peacock", description: "Lives for admiration.", mission: "Seek admiration. Pose as though a portrait of you will become a national monument.", fieldLabel: "ARTIST GUESSED" },
    { name: "Owl", description: "Wise, in a way that helps no one.", mission: "Give two pieces of wise-sounding but completely impractical advice.", fieldLabel: "ARTIST GUESSED" },
    { name: "Cat", description: "Attention is a thing that happens on its terms.", mission: "Demand attention, then behave as though receiving it was your idea.", fieldLabel: "ARTIST GUESSED" },
    { name: "Squirrel", description: "Always preparing for a shortage.", mission: "Warn the group about a harmless imaginary shortage and propose an absurd preparation plan.", fieldLabel: "ARTIST GUESSED" },
    { name: "Tortoise", description: "In no hurry. Ever.", mission: "Answer slowly and calmly. Persuade someone that the group has all the time in the world.", fieldLabel: "ARTIST GUESSED" },
  ],
};

const BUREAUCRACY: SeedExperience = {
  id: "exp-bureaucracy",
  name: "Bureaucracy",
  description: "Apply for a mysterious approval from an office with questionable authority.",
  icon: "stamp",
  setup: "Desk, stamp, ink pad, volunteer official. Stamp guests' receipts as souvenirs.",
  props: "Desk, stamp, ink pad, official's name plate",
  music: "None, or distant elevator music.",
  opening: "State your business. If you do not have business, one will be assigned.",
  closing: "The department is closed. All experiences are final.",
  sequence: [
    { at: "0:00", text: "Begin applications. The official takes names and nothing else." },
    { at: "1:00", text: "Invent one simple rule that makes no sense, and enforce it." },
    { at: "2:00", text: "Allow arguments and testimony." },
    { at: "4:00", text: "Issue stamps or \"pending\" decisions." },
    { at: "4:45", text: "Close the office." },
  ],
  notes: "Keep the official's tone deadpan. Every guest leaves with either a stamp or a Pending.",
  roles: [
    { name: "Applicant", description: "Here to be approved, for something.", mission: "Obtain a stamp without discovering what it approves.", stampArea: true },
    { name: "Inspector", description: "Trusts nothing that cannot be demonstrated.", mission: "Ask the official to demonstrate their qualifications through a ridiculous task.", stampArea: true },
    { name: "VIP", description: "Has an appointment that no record confirms.", mission: "Explain why your imaginary appointment should move you to the front.", stampArea: true },
    { name: "Witness", description: "Saw something impossible. Probably.", mission: "Give a short account of an impossible event. Change one detail when questioned.", stampArea: true },
    { name: "Auditor", description: "Follows the paperwork to its source.", mission: "Find out who is in charge and request evidence of their authority.", stampArea: true },
    { name: "Translator", description: "Makes official language even more official.", mission: "Translate one official statement into a more confusing version.", stampArea: true },
  ],
};

const SCARFACE: SeedExperience = {
  id: "exp-scarface",
  name: "Scarface",
  description: "Tony is taking over. He storms a final meeting to take the empire from the Rival Boss, and everyone has a price for who ends up in charge.",
  icon: "hat",
  setup: "Music, a table if available, and an optional stamp. The host supplies brief prompts and music but does not receive a guest receipt.",
  props: "Paperwork, a stamp, an imaginary set of keys or a briefcase",
  music: "Something dramatic for the standoff; change the track at 4:30 for the new boss's victory.",
  opening: "Tony is taking over. The Rival Boss does not know it yet, and the handover needs one final approval.",
  closing: "Tony runs the place now. Management remains uncertain.",
  sequence: [
    { at: "0:00", text: "Tony arrives and announces he is taking over from the Rival Boss. The Rival Boss objects. Everyone introduces themselves in character." },
    { at: "1:00", text: "The Rival Boss bargains to keep the job, the gang members pick a side, and the officer demands conditions before approving the handover paperwork. With six guests, the accountant interrupts with the unpaid expense." },
    { at: "3:30", text: "Host: the handover hour has arrived. The Rival Boss must hand over the keys, or name a ridiculous reason not to. The officer issues a theatrical decision." },
    { at: "4:30", text: "Music changes. Everyone salutes the new boss with a dramatic pose, toast, or short dance, and the Rival Boss makes an exit." },
  ],
  notes: "An original comedic improvisation inspired by a crime-film setting. Guests need no script or knowledge of the film. Keep the action verbal and theatrical. Four guests: Boss (Tony), Rival Boss, Corrupt Officer, Gang Member One. Five add Gang Member Two. Six add the Accountant.",
  roles: [
    { name: "Boss", description: "You are Tony, and tonight you are taking over.", mission: "Announce that you are taking over from the Rival Boss. Win over the gang, get the officer to approve the handover, and make the Rival Boss give up the keys with a dramatic farewell.", instruction: "You are Tony. Tonight, you take over.", fieldLabel: "MY FIRST ORDER" },
    { name: "Rival Boss", description: "You run this empire, and you are not leaving quietly.", mission: "Refuse to hand over until Tony meets one ridiculous condition. Persuade one gang member to stay loyal to you. Do not admit how much you fear losing the job." },
    { name: "Corrupt Officer", description: "Your approval is required for the handover.", mission: "Demand an imaginary favor, an honorary title, or a ceremonial dance before you stamp the takeover paperwork. Then announce a completely arbitrary condition.", stampArea: true },
    { name: "Gang Member One", description: "Ready to back the winner, whoever that is.", mission: "Ask Tony for a promotion in the new order, then persuade him to make you second-in-command for at least ten seconds. Give your first absurd order." },
    { name: "Gang Member Two", description: "Not sure who to back.", mission: "Negotiate one strange workplace benefit with whichever boss will pay most, then convince another person that your deal is excellent." },
    { name: "Accountant", description: "Controls the imaginary books.", mission: "Announce one absurd unpaid expense. Refuse to transfer the accounts until someone agrees to settle it with a speech, a toast, or a dance." },
  ],
};

const GREENFAIRY: SeedExperience = {
  id: "exp-greenfairy",
  name: "GreenFairy",
  description: "Build one poem together, one line at a time, for the Green Fairy, the muse who only listens to poems made by a crowd.",
  icon: "fairy",
  setup: "Pencils. A sheet or small whiteboard where the host writes the poem as it grows (optional). Soft green light helps. No poetry experience needed.",
  props: "Pencils, a sheet of paper or small whiteboard, green light",
  music: "Quiet and dreamy: harp, ambient pads, or nothing at all.",
  opening: "The Green Fairy is listening. Give her one line at a time.",
  closing: "The Fairy has heard enough. The poem is yours to keep.",
  sequence: [
    { at: "0:00", text: "Invite the group in: the Fairy only listens to poems built a line at a time. Each receipt gives a job. Nobody has to be good, and anyone can pass or whisper." },
    { at: "0:45", text: "The Summoner speaks line one. Then each guest adds one line that builds on the line before. The Keeper goes last. Write the poem on the sheet as it grows." },
    { at: "3:30", text: "Read the whole poem aloud together, or ask the Keeper to." },
    { at: "4:15", text: "Everyone repeats the final line as a murmur. Bow to the Fairy." },
  ],
  notes: "Rhyme is optional. The Summoner always goes first and the Keeper always last; everyone else goes in any order that feels right. Keep it kind and family-friendly: the Green Fairy is a muse, so there is nothing to drink and no pressure to perform. Read the finished poem back slowly. It is usually better than anyone expected.",
  roles: [
    { name: "Summoner", description: "Calls the Green Fairy and starts the poem.", mission: "Speak the first line of the poem aloud. Call the Green Fairy by name and include a color.", instruction: "You go first.", artKind: "asset", graphic: "green-fairy", fieldLabel: "MY LINE" },
    { name: "Painter", description: "Sees things the rest of us missed.", mission: "Add the next line. Give the poem one strange, concrete image, something we can see, touch or smell. Do not explain it.", artKind: "asset", graphic: "green-fairy", fieldLabel: "MY LINE" },
    { name: "Trickster", description: "The Fairy's favorite. Loves a surprise.", mission: "Add a line that turns the poem somewhere nobody expected. Keep a straight face.", artKind: "asset", graphic: "green-fairy", fieldLabel: "MY LINE" },
    { name: "Keeper", description: "Closes the poem and keeps the Fairy's secrets.", mission: "Speak the last line. Bring back one word from the first line, then bow to the Fairy.", instruction: "You go last.", artKind: "asset", graphic: "green-fairy", fieldLabel: "MY LINE" },
    { name: "Rhymer", description: "Cannot resist a matching sound.", mission: "Add a line that rhymes with the line before yours, or only almost rhymes. Wink if you cheated.", artKind: "asset", graphic: "green-fairy", fieldLabel: "MY LINE" },
    { name: "Whisperer", description: "Speaks so softly the room leans in.", mission: "Say your line as a whisper. Then ask the whole group to murmur it back to you.", artKind: "asset", graphic: "green-fairy", fieldLabel: "MY LINE" },
  ],
};

const PSYCHIC: SeedExperience = {
  id: "exp-psychic",
  name: "Psychic",
  description: "The Psychic Office is open. Every guest has a secret gift and reads the others, then the group makes one shared prophecy.",
  icon: "orb",
  setup: "A small table with an imaginary (or real) crystal ball, a scarf or cloth if you have one, and dim purple light. The host plays the Oracle. No touching: all readings are done in the air.",
  props: "Optional: crystal ball, scarf, candle-style lights, a bell",
  music: "Mysterious but light: theremin, slow synth, or a drone with a bell now and then.",
  opening: "The Psychic Office is open. Your gift is on your receipt. Do not tell anyone what you see.",
  closing: "The future has been read. It will not be explained.",
  sequence: [
    { at: "0:00", text: "Oracle opens the office: every receipt holds a secret gift, to be performed on another guest. Nobody touches anyone. Everyone may pass." },
    { at: "0:45", text: "Readings begin. Each guest performs their gift on someone else; the Oracle nudges the quiet ones and rings the bell between readings." },
    { at: "3:30", text: "The Oracle asks: what does the whole group see? Go around the circle, one word each, and the Oracle strings them into one shared prophecy." },
    { at: "4:30", text: "Drumroll. The Oracle reads the shared prophecy aloud, the group gasps, and the office closes." },
  ],
  notes: "Entertainment only: nothing here predicts anything. Keep readings kind and silly, with no real names, health, money or relationship predictions. The best readings are extremely specific and slightly wrong. The Oracle keeps the energy up and makes sure everyone gets read at least once.",
  roles: [
    { name: "Palm Reader", description: "Reads fate in the lines of a hand.", mission: "Study someone's palm from a polite distance, without touching. Announce one line you see, and what it means. Be confident and very specific.", artKind: "asset", graphic: "psychic-orb", fieldLabel: "MY PREDICTION" },
    { name: "Mind Reader", description: "Hears what others are thinking.", mission: "Pick someone and announce exactly what they are thinking right now. Be extremely specific and extremely wrong, then act amazed when you are corrected.", artKind: "asset", graphic: "psychic-orb", fieldLabel: "MY PREDICTION" },
    { name: "Crystal Gazer", description: "Sees the future in the glass.", mission: "Gaze into an imaginary crystal ball and describe, in one sentence, what happens to the group tonight. Include one unexpected animal.", artKind: "asset", graphic: "psychic-orb", fieldLabel: "MY PREDICTION" },
    { name: "Medium", description: "Speaks for spirits who have opinions.", mission: "Channel a spirit who is here for someone in the group. Give the spirit a name, an era, and one small grievance. Change your voice.", artKind: "asset", graphic: "psychic-orb", fieldLabel: "MY PREDICTION" },
    { name: "Aura Reader", description: "Sees the colors around people.", mission: "Describe someone's aura: its color, and what it says about them. Squint dramatically. Ask them to confirm.", artKind: "asset", graphic: "psychic-orb", fieldLabel: "MY PREDICTION" },
    { name: "Tarot Dealer", description: "Deals fate, one invisible card at a time.", mission: "Deal three invisible cards for someone: Past, Present, Future. Name each card and say what it means. At least one must be a vegetable.", artKind: "asset", graphic: "psychic-orb", fieldLabel: "MY PREDICTION" },
  ],
};

export const SEED_LIGHTS: Record<string, string> = {
  "exp-dj": "#ff2bd6", "exp-magic-squares": "#ffc233", "exp-escher": "#1fd1c6",
  "exp-animals": "#7bd34a", "exp-bureaucracy": "#d9ffd0", "exp-scarface": "#e01b1b", "exp-greenfairy": "#39e66b", "exp-psychic": "#8a2be2",
};

export const SEED_EXPERIENCES: SeedExperience[] = [DJ, MAGIC, ESCHER, ANIMALS, BUREAUCRACY, SCARFACE, GREENFAIRY, PSYCHIC];
