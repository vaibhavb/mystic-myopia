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
  /** Dealt only to groups of this size or more / or fewer. */
  minGroup?: number;
  maxGroup?: number;
}

export interface SeedExperience {
  id: string;
  name: string;
  description: string;
  icon: string;
  durationSeconds?: number;
  minParticipants?: number;
  setup: string;
  props: string;
  music: string;
  opening: string;
  closing: string;
  sequence: SequenceStep[];
  notes: string;
  roles: SeedRole[];
}

// Midwinter Magick 2026 edition: a table in Buena Vista Park. Groups of 1 to 6, drawn at random from the roles below.
// Everything is kind, flame-free, and stays on public ground. Missions are deliberately generic so they work whichever sites are open.

const SOOTH_ART = { artKind: "none" as const, fieldLabel: "MY INTENTION" };

/** Each role is a VOICE; the receipt's name, description and reading are computed from the guest's birth date (shared/panchang.ts). */
const ORACLE: SeedExperience = {
  id: "exp-oracle",
  name: "Oracle",
  description: "Give your birth date and the Oracle reads your panchang: your Moon star, your day, your tithi, and what they say about tonight.",
  icon: "orb",
  durationSeconds: 150,
  setup: "Red table, white sign, a few lights, the printer. The volunteer is the Oracle. Ask each guest for a birth date (a birth time and place, if they know it, make it sharper). Print, then read each reading aloud in the voice on the receipt.",
  props: "Table, lights, printer, optional bell",
  music: "Quiet. Let the park be the soundtrack.",
  opening: "Welcome, Midwinterian. Give me the day you arrived, and I will tell you where the Moon was.",
  closing: "The Oracle has spoken. Do not explain it. Go.",
  sequence: [
    { at: "0:00", text: "Ask how many are in the group (1 to 6). For each guest, type the birth date and, if they know it, the birth time and where they were born. No time means sunrise." },
    { at: "0:30", text: "Print. Read each guest's reading aloud, slowly and with total confidence: the Moon star first, then the day, then the tithi advice. Pass or whisper is always fine." },
    { at: "1:30", text: "Close with the line printed in the guest's voice. Point them to Passport if they want a destination, and mention Solstice, the light game at the red table." },
    { at: "2:00", text: "Names, birth dates and times are never saved. Only the printed reading is." },
  ],
  notes: "Entertainment only. A panchang is the Hindu almanac: weekday (vara), lunar day (tithi), Moon star (nakshatra), yoga and karana. Readings come from the Sun and Moon positions at the birth date and time (sidereal, Lahiri). Without a time we use sunrise, and without a place we assume US Pacific time (daylight saving is ignored), so a guest born elsewhere can land a step off. That is fine: say so and enjoy it. Keep every reading warm and silly; never read health, money or relationships.",
  roles: [
    { name: "The Gentle Sage", description: "Speaks softly, believes in you.", mission: "Reading comes from the guest's birth date.", ...SOOTH_ART },
    { name: "The Dramatic Seer", description: "Everything is an omen.", mission: "Reading comes from the guest's birth date.", ...SOOTH_ART },
    { name: "The Cosmic Auntie", description: "Predicts, then worries about you.", mission: "Reading comes from the guest's birth date.", ...SOOTH_ART },
    { name: "The Deadpan Pandit", description: "Says it flatly. Means it a little.", mission: "Reading comes from the guest's birth date.", ...SOOTH_ART },
    { name: "The Sleepy Mystic", description: "Reads the stars between yawns.", mission: "Reading comes from the guest's birth date.", ...SOOTH_ART },
    { name: "The Midwinter Oracle", description: "Knows the longest night by name.", mission: "Reading comes from the guest's birth date.", ...SOOTH_ART },
  ],
};

const MAGIC: SeedExperience = {
  id: "exp-magic-squares",
  name: "Magic Squares",
  description: "Slow down, trace a pattern, and discover thirty-four. A meditation on the Jain magic square, for the longest night.",
  icon: "grid",
  durationSeconds: 180,
  setup: "Supply pencils. Allow a moment of quiet before anyone speaks.",
  props: "Pencils",
  music: "None. Let the park be quiet.",
  opening: "Follow four numbers. Notice what returns.",
  closing: "Different paths. Thirty-four.",
  sequence: [
    { at: "0:00", text: "Hand out pencils. Invite guests to look at the square in silence." },
    { at: "1:00", text: "Quiet tracing: each guest follows the path on their receipt." },
    { at: "2:15", text: "Invite guests to share their paths and sums, one at a time." },
    { at: "2:45", text: "Say \"Thirty-four\" together." },
  ],
  notes: "Keep it contemplative, not competitive. Rows, columns, both main diagonals, corners, the centre block and adjoining 2x2 blocks all total 34; blocks can also wrap across opposite edges. Do not suggest that any four numbers total 34. Describing this as a meditation is this installation's interpretation, not a claim about the inscription's original purpose. Reference: https://www.vitraag.com/2026/09/11/jain-magic-squares-a-meditation-on-thirty-four/",
  roles: [
    { name: "Row", description: "Walks the square sideways.", mission: "Choose a row. Trace and slowly add its numbers.", artKind: "magic_square" },
    { name: "Column", description: "Walks the square downward.", mission: "Follow a column; share its sum.", artKind: "magic_square" },
    { name: "Diagonal", description: "Crosses the square corner to corner.", mission: "Trace a main diagonal and compare it with another guest's path.", artKind: "magic_square" },
    { name: "Corners", description: "Keeper of the four edges.", mission: "Circle the four corners. Add them aloud.", artKind: "magic_square" },
    { name: "Center", description: "Rests at the middle.", mission: "Circle the central four cells. Compare with the corners.", artKind: "magic_square" },
    { name: "Traveler", description: "Leaves one edge and arrives at the other.", mission: "Explore an edge-wrapping block: 14, 7, 11, 2.", artKind: "magic_square" },
  ],
};

const BUREAU_NOTE = "Present this to the clerk. The Ministry will review it, or not.";
const form = (name: string, description: string, mission: string) => ({ name, description, mission, instruction: BUREAU_NOTE, stampArea: true });

const BUREAUCRACY: SeedExperience = {
  id: "exp-bureaucracy",
  name: "Bureaucracy",
  description: "The Ministry of Maybe is open. Every receipt is a form with a strange request. Present it, argue for it, and wait for a stamp.",
  icon: "stamp",
  durationSeconds: 120,
  setup: "Red table, stamp, ink pad, a name plate if you have one. The volunteer is the Ministry's only clerk. Stamp each receipt APPROVED, DENIED or PENDING: it never matters which.",
  props: "Stamp, ink pad, pens, name plate",
  music: "None, or distant elevator music.",
  opening: "State your business. If you do not have business, a form will be assigned.",
  closing: "The Ministry is now closed. All stamps are provisional.",
  sequence: [
    { at: "0:00", text: "Print one form per guest. Each is a different request. There are no roles: everyone is simply an applicant." },
    { at: "0:30", text: "Each guest reads their request to the clerk with a straight face and argues for it for ten seconds." },
    { at: "1:15", text: "The clerk invents one rule that makes no sense, then stamps. Maybe is also an answer." },
    { at: "1:45", text: "Close the window. 'The Ministry has other matters pending.'" },
  ],
  notes: "Deadpan is the whole joke. Never refuse harshly: the answer is always a stamp, a Pending, or 'come back tomorrow'. Every request is harmless and silly. Keep them away from anything real: no laws, no government names, no money.",
  roles: [
    form("Form 7-B", "Request to Borrow Tonight's Moon", "Apply to borrow the Moon for one hour. State what you will do with it, and when you will return it."),
    form("Form 12-A", "Permit for One Small Cloud", "Apply to keep one small cloud indoors. Describe its name, its mood, and its feeding schedule."),
    form("Form 3-C", "Petition to Rename Tuesday", "Choose a better name for Tuesday. Present three reasons to the clerk."),
    form("Form 19-X", "Certificate of Almost Being Right", "Prove you were almost right about something. Bring a witness."),
    form("Form 4-Q", "Waiver of Mild Inconvenience", "Request to waive one small inconvenience tonight. Argue it well."),
    form("Form 88-D", "Approval for a Sudden Dance", "Seek permission for one sudden dance of no more than eight counts. Demonstrate."),
    form("Form 2-M", "Application for a Larger Pocket", "Request a larger pocket. Describe what you plan to keep in it."),
    form("Form 51-R", "Report of a Missing Sock", "Report a sock lost in the line of duty. Describe it. Mourn it briefly."),
    form("Form 9-T", "License to Whisper a Secret", "Apply for one whisper-sized secret. Whisper it to the clerk, who will not tell."),
    form("Form 66-L", "Lantern Registration", "Register one light you are carrying, with its name, color, and a short biography."),
    form("Form 14-Z", "Appeal for a Better Tomorrow", "File an appeal against yesterday. Offer one small improvement."),
    form("Form 33-F", "Request to Be Called Doctor", "Apply to be addressed as Doctor of Something, for five minutes. Name your doctorate."),
  ],
};

const FAIRY = { artKind: "asset" as const, graphic: "green-fairy" };
const LINE_NOTE = "Group game: read your line in number order, the way it says. When the last line is done, everyone says: Thank you, Green Fairy.";
const POEM_NOTE = "Read it aloud, slowly, to the Green Fairy. Then tell her which line glows brightest.";

/** 3 to 6 guests: one performed line from each poem, read in number order as a collage poem. */
const lineRole = (n: number, poet: string, how: string, lines: string, source: string) => ({
  name: `Line ${n}: ${poet}`,
  description: `Line ${n} of 6. Say it ${how}.`,
  mission: `${lines}\n- ${source}`,
  instruction: LINE_NOTE,
  fieldLabel: "MY OWN LINE",
  minGroup: 3, maxGroup: 6,
  ...FAIRY,
});

/** 1 or 2 guests: the whole poem. */
const poemRole = (name: string, by: string, text: string) => ({
  name, description: `By ${by}.`,
  mission: text,
  instruction: POEM_NOTE,
  fieldLabel: "BRIGHTEST LINE",
  minGroup: 1, maxGroup: 2,
  ...FAIRY,
});

const GREENFAIRY: SeedExperience = {
  id: "exp-greenfairy",
  name: "GreenFairy",
  description: "The Green Fairy loves a poem about light. One or two guests each get a whole poem to read. Three to six each get one line, and together they make a brand-new poem.",
  icon: "fairy",
  durationSeconds: 210,
  setup: "Soft green light helps. Pencils and a sheet or small whiteboard where the host writes the poem as it grows (optional). No poetry experience needed.",
  props: "Pencils, paper or small whiteboard, green light",
  music: "Soft, or none.",
  opening: "The Green Fairy is listening. Read her something bright.",
  closing: "The Fairy has heard enough. The poem is yours to keep.",
  sequence: [
    { at: "0:00", text: "One or two guests: each gets a whole poem. Three to six guests: each gets one numbered line, with a way to say it (a ghostly whisper, a tiger's growl and so on). The lines come from six different poems and sit side by side as a collage." },
    { at: "0:45", text: "One or two guests: read your poem aloud to the Fairy, then swap receipts and read each other's. Three to six: line up in number order. Each reads their line the way the receipt says. With fewer than six, some numbers are simply missing." },
    { at: "2:00", text: "Group game, round two (the Echo): after each line, everyone repeats it back together. Round three (the Fairy's Pick): everyone points at the line that glows brightest, and the group chants the winner three times." },
    { at: "3:00", text: "Optional: each guest adds one line of their own about light. Read the whole poem aloud together, then say: Thank you, Green Fairy." },
  ],
  notes: "Every poem and line is in the public domain, and each poem is cut to at most six lines: Robert Frost (Fire and Ice, 1920), Christina Rossetti (In the Bleak Midwinter, first verse, 1872), William Blake (The Tyger, first stanza, 1794), Robert Louis Stevenson (The Lamplighter, 1885), William Wordsworth (My Heart Leaps Up, 1807) and John Keats (Bright Star, 1838). The Frost poem is also on the Green Fairy favorites page at vitraag.com. The line game is meant to be strange: the lines will not rhyme or continue each other, so let it be silly. Keep it kind and family-friendly. The Green Fairy is a muse, so there is nothing to drink and no pressure to perform.",
  roles: [
    lineRole(1, "Frost", "in a ghostly whisper", "Some say the world will end in fire,", "Robert Frost, Fire and Ice (1920)"),
    lineRole(2, "Rossetti", "shivering, as if it is very cold", "Snow had fallen, snow on snow,", "Christina Rossetti, In the Bleak Midwinter (1872)"),
    lineRole(3, "Blake", "with a tiger's growl", "Tyger Tyger, burning bright,", "William Blake, The Tyger (1794)"),
    lineRole(4, "Stevenson", "while miming a lamplighter on a ladder", "With lantern and with ladder he comes posting up the street.", "Robert Louis Stevenson, The Lamplighter (1885)"),
    lineRole(5, "Wordsworth", "with a big leap on \"leaps\"", "My heart leaps up when I behold", "William Wordsworth, My Heart Leaps Up (1807)"),
    lineRole(6, "Keats", "slowly, pointing up at the sky", "Bright star, would I were stedfast as thou art", "John Keats, Bright Star (1838)"),
    poemRole("Fire and Ice", "Robert Frost (1920), the opening", "Some say the world will end in fire,\nSome say in ice.\nFrom what I've tasted of desire\nI hold with those who favor fire."),
    poemRole("In the Bleak Midwinter", "Christina Rossetti (1872), the end of the first verse", "Earth stood hard as iron,\nWater like a stone;\nSnow had fallen, snow on snow,\nSnow on snow,\nIn the bleak midwinter,\nLong ago."),
    poemRole("The Tyger", "William Blake (1794), the first stanza", "Tyger Tyger, burning bright,\nIn the forests of the night;\nWhat immortal hand or eye,\nCould frame thy fearful symmetry?"),
    poemRole("The Lamplighter", "Robert Louis Stevenson (1885), the first verse", "My tea is nearly ready and the sun has left the sky;\nIt's time to take the window to see Leerie going by;\nFor every night at tea-time and before you take your seat,\nWith lantern and with ladder he comes posting up the street."),
    poemRole("My Heart Leaps Up", "William Wordsworth (1807), the opening", "My heart leaps up when I behold\nA rainbow in the sky:\nSo was it when my life began;\nSo is it now I am a man;\nSo be it when I shall grow old,\nOr let me die!"),
    poemRole("Bright Star", "John Keats (1838), the opening", "Bright star, would I were stedfast as thou art\u2014\nNot in lone splendour hung aloft the night\nAnd watching, with eternal lids apart,\nLike nature's patient, sleepless Eremite,\nThe moving waters at their priestly task\nOf pure ablution round earth's human shores,"),
  ],
};

const PASSPORT_NOTE = "Stay on public ground and keep your group together. Bring this back to the red table for a stamp. Hours are from the festival map and may change.";
const stop = (name: string, hours: string, mission: string) => ({ name, description: `Open ${hours}. Close to our table.`, mission, instruction: PASSPORT_NOTE, stampArea: true });
const anywhere = (name: string, description: string, mission: string) => ({ name, description, mission, instruction: PASSPORT_NOTE, stampArea: true });

const PASSPORT: SeedExperience = {
  id: "exp-passport",
  name: "Passport",
  description: "Your receipt names a nearby site to visit and a small mission once you get there. Come back for a stamp.",
  icon: "stamp",
  durationSeconds: 90,
  setup: "Red table with the stamp and ink pad. Each receipt is a passport page: when guests come back, stamp the box and ask what they found. The named stops are the sites closest to us in Buena Vista Park, taken from the festival map.",
  props: "Stamp, ink pad, pens, printer, a festival map if you have one",
  music: "None.",
  opening: "Your passport is open. Somewhere close is the stop on your receipt.",
  closing: "Stamped and final. Bring it back and tell us what you found.",
  sequence: [
    { at: "0:00", text: "Print one passport per guest. Each names a nearby site or a kind of place to find, plus a small mission." },
    { at: "0:30", text: "Read the stop aloud and point the way. Remind them: public ground only, stay together, be kind to site hosts, and check the hours on the receipt." },
    { at: "1:00", text: "Stamp it when they return and ask what they found." },
  ],
  notes: "Named stops are all within about 400 m of the table: Mouse Tarot, Pretty Messy, Earl of Worm, White Elephant, Orbital Mechanics for Ravers, TrollTown, Butoh Ghost Ensemble and Yalda Night (final stop, only open 11:00-11:15 PM). Missions never assume what a site is: they ask guests to say hello, ask one question, and say thanks. If a site is closed or has moved, stamp the page anyway and ask what they found instead. Do not send guests to a host who has not agreed to be visited: if a host asks not to be on the list, delete that role in Edit.",
  roles: [
    stop("Mouse Tarot", "9-11 PM", "Find Mouse Tarot and ask the host what they are offering tonight. Thank them whether or not you take part."),
    stop("Pretty Messy", "until 11 PM", "Find Pretty Messy. Ask the host what the messiest part of the night has been so far."),
    stop("Earl of Worm", "all night", "Find the Earl of Worm. Greet them formally, by name, with a small bow."),
    stop("White Elephant", "all night", "Find White Elephant. Ask the host what the strangest thing here is, and look at it for a full ten seconds."),
    stop("Orbital Mechanics for Ravers", "8:30-10:30 PM", "Find Orbital Mechanics for Ravers. Join in for four counts of eight, or clap along from the edge."),
    stop("TrollTown", "9-10:30 PM", "Find TrollTown. Ask the nearest troll their name, and trade yours."),
    stop("Butoh Ghost Ensemble", "all night", "Find the Butoh Ghost Ensemble. Watch in silence for one full minute. Whisper a thank-you when you leave."),
    stop("Yalda Night", "11:00-11:15 PM only", "Be at Yalda Night for its short gathering, the last stop of your night. Ask what makes it the longest night."),
    anywhere("The Glowing Wall", "Find a wall or surface alive with moving light.", "Stand in front of it until the color changes. Take a photo of the glow, not of faces."),
    anywhere("The Warm Cup", "Find someone serving something warm.", "Ask what is in it. Thank them whether or not you drink it."),
    anywhere("The Hidden Sign", "Find a sign or marking that points nowhere.", "Decide together where it is really pointing."),
    anywhere("The Map Keeper", "Find another guest holding a Midwinter map.", "Trade one wish, or one favorite site, with them."),
  ],
};

const NIGHT_NOTE = "Answer only your own call. Never point a light at anyone's face. All together at the end: THE LIGHT RETURNS.";
const power = (name: string, call: string, description: string, mission: string) => ({
  name, description: `Your power answers ${call}. ${description}`, mission, instruction: NIGHT_NOTE,
  artKind: "asset" as const, graphic: "winter-sun", fieldLabel: "STEPS WON",
});

const RETURN: SeedExperience = {
  id: "exp-return",
  name: "Solstice",
  description: "A light game for 2 to 6. The Longest Night is creeping closer. Use your lights and your voices to chase it out of the park.",
  icon: "moon",
  durationSeconds: 180,
  minParticipants: 2,
  setup: "The volunteer plays the Longest Night. Everyone needs a light: phone flashlight, battery candle or glow-stick (no open flame). Find a clear patch of ground, and stand the players in a group. The Night stands about ten steps away, in a coat, looking deadpan.",
  props: "Lights for everyone (battery only), printer, optional projector or bell",
  music: "None, or a low drone that fades when the Night loses.",
  opening: "It is the longest night of the year, and it has come for your light. Hold onto it.",
  closing: "The Night is gone. The light returns. All experiences are final.",
  sequence: [
    { at: "0:00", text: "Print one power per player. Each answers one of the Night's six calls: OUT, WIND, FOG, SHADOW, QUIET and COLD. Have everyone read their power aloud, and turn their lights on." },
    { at: "0:45", text: "The Night calls one move, loudly and slowly. The player whose power matches has five seconds to answer it. If they do, the Night takes two big steps back. If not, the Night takes one step forward (never touching anyone) and gloats." },
    { at: "1:30", text: "Keep calling moves, in any order. With fewer than six players, only call moves whose power is in the group. Stop when the Night is out of range, which is usually five answers." },
    { at: "2:30", text: "The Night concedes. Everyone counts down from ten together, raises their lights, and says: THE LIGHT RETURNS. Cheer once and hold the glow for a breath." },
  ],
  notes: "The Night always loses: the only question is how loudly. Keep it kind and silly. The Night should be dramatic, never scary, and never get closer than arm's length. Battery lights, phone lights or glow-sticks only: no open flame. Lights point at the ground or the sky, never at faces. Calls: OUT = everyone switches their light off. WIND = everyone turns their back. FOG = lights get covered. SHADOW = the Night creeps forward. QUIET = nobody talks. COLD = everyone shivers. Run it at any time. It makes a good closing event if you gather a crowd around 10:15 PM.",
  roles: [
    power("Spark", "OUT", "Relights the whole group.", "When the Night calls OUT, everyone switches their light off. Count three, then switch yours on first and shout SPARK! Everyone relights and cheers."),
    power("Windbreaker", "WIND", "Shields the light.", "When the Night calls WIND, everyone turns their back to it. Cup your hands around the nearest light and shield your neighbors. Say: Not tonight."),
    power("Beacon", "FOG", "Cuts through any fog.", "When the Night calls FOG, raise your light high and sweep it slowly in a circle until the fog lifts. Say: I see you."),
    power("Mirror", "SHADOW", "Sends the dark back.", "When the Night calls SHADOW, aim your light at the ground just in front of the Night, never at eyes, and flash it three times. Say: Go back."),
    power("Singer", "QUIET", "Fills any silence.", "When the Night calls QUIET, hum or sing one line of any song, as quietly as you like. Everyone else joins on the second line."),
    power("Warmer", "COLD", "Brings the heat.", "When the Night calls COLD, rub your hands together, then high-five every other player. The Night cannot stand high-fives."),
  ],
};

export const SEED_LIGHTS: Record<string, string> = {
  "exp-oracle": "#e01b1b", "exp-magic-squares": "#ffc233", "exp-bureaucracy": "#d9ffd0",
  "exp-greenfairy": "#39e66b", "exp-passport": "#f4f4f4", "exp-return": "#ffb347",
};

export const SEED_EXPERIENCES: SeedExperience[] = [ORACLE, MAGIC, BUREAUCRACY, GREENFAIRY, PASSPORT, RETURN];

/** Experiences whose text changed enough that the seeder rewrites them (only safe because they have no edits worth keeping). */
export const SEED_REWRITE: Record<number, string[]> = { 2: ["exp-oracle", "exp-return"], 3: ["exp-return", "exp-passport"], 4: ["exp-greenfairy"], 5: ["exp-greenfairy"], 6: ["exp-greenfairy", "exp-oracle"], 7: ["exp-return", "exp-bureaucracy"] };
