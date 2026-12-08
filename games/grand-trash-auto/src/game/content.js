// Words the shift is made of. Properties, residents and streets are
// fictional; the work follows Ally Waste's service lines (see SERVICES).
// Bulk items follow the bulk-tracking catalog Ally's crews report with
// (Waste, Recyclable and Excluded types).
//
// A shift visits three properties, one of each kind Ally serves: a
// garden-style community, a luxury mid-rise, and an urban high-rise.

export const PROPERTIES = {
  garden: {
    title: "Cypress Gardens",
    kind: "Garden-style community",
    blurb: "Three-story walk-ups and carports. Haul bulk from the curbs, level the dumpster corrals.",
    areas: ["Building 3 Lot", "Carport Row B", "Clubhouse Drive", "Pool Service Lane", "Building 12 Corral", "Dog Park Loop", "North Gate Lane", "Building 7 Lot", "Maintenance Drive", "Mailroom Loop"],
    items: { waste: 0.36, recyclable: 0.14, excluded: 0.1, trashout: 0.12, dumpster: 0.24, cleanup: 0.1, bulkplus: 0.08, wash: 0.08, odor: 0.07, bluebag: 0.07, organics: 0.06, cardboard: 0.05 },
    side: ["parked car"],
    lane: ["cone", "pothole"],
    peds: [1, 2],
    closed: ["Moving truck blocking the lane", "Gate stuck closed", "Paving crew in the lot"],
    traffic: ["Residents leaving for work", "Landscaping crew", "School bus loading"],
  },
  luxury: {
    title: "The Larkspur",
    kind: "Luxury mid-rise",
    blurb: "Interior-corridor buildings with chutes. Pull compactors for the hauler, break down cardboard.",
    areas: ["Service Drive", "Loading Court", "Compactor Alley", "Motor Court", "Podium Ramp", "Leasing Drive", "Garage Entry", "Amenity Deck Lane"],
    items: { compactor: 0.2, cardboard: 0.18, waste: 0.28, recyclable: 0.14, excluded: 0.1, dumpster: 0.14, valet: 0.18, chute: 0.12, cleanup: 0.1, bulkplus: 0.06, wash: 0.07, odor: 0.07, bluebag: 0.07, organics: 0.07, trashout: 0.06 },
    side: ["parked car", "delivery van"],
    lane: ["cone"],
    peds: [1, 2],
    closed: ["Garage gate down", "Valet stand in the drive", "Window washers' lift"],
    traffic: ["Move-in day at the dock", "Package trucks double parked", "Rideshare pickups"],
  },
  urban: {
    title: "Skyline Tower",
    kind: "Urban high-rise",
    blurb: "City streets and loading docks. Tight lanes, taxis, and a lot of cardboard.",
    areas: ["Market St", "Loading Dock Alley", "Union Ave", "5th & Main", "Harbor Blvd", "Center St", "Elm Alley", "Station Plaza"],
    items: { compactor: 0.16, cardboard: 0.2, waste: 0.26, recyclable: 0.12, excluded: 0.1, trashout: 0.16, dumpster: 0.08, valet: 0.16, chute: 0.14, cleanup: 0.1, bulkplus: 0.05, wash: 0.08, odor: 0.08, bluebag: 0.08, organics: 0.07 },
    side: ["parked car", "taxi", "delivery van"],
    lane: ["pothole", "scooter", "cone"],
    peds: [2, 3],
    closed: ["Street fair setup", "Water main repair", "Film crew permit"],
    traffic: ["Rush hour", "Bus lane backup", "Crosswalk crowds"],
  },
};

export const ORDER = ["garden", "luxury", "urban"];

// Public roads the crew takes between properties.
export const COMMUTE_ROADS = ["Main St", "Route 9", "Frontage Rd", "Mill Ave", "Baseline Rd", "Ray Rd", "University Dr", "Canal St", "Pecos Rd"];

// Cubic yards each service pickup takes on the trailer. Leveling a dumpster
// and pulling a compactor are done in place and take no room.
export const VOLUME = {
  trashout: 2, cardboard: 1, callback: 2, dumpster: 0, compactor: 0,
  valet: 0, chute: 1, bluebag: 0.5, organics: 0.5, bulkplus: 3,
  cleanup: 0, wash: 0, odor: 0,
};

// Ally Waste's service lines (the waste line types in Ally Home, plus valet
// and Trash Area Cleanup from the valet side). Every shift runs the three
// basics and a rotating handful of the rest, so no two shifts look alike.
// `kinds` are the kerb pickups that stand for the service; `pts` what one is
// worth; `work` how the loader does it: carry it to the trailer ("item"),
// lift the bags out of it ("bags"), or do the job where it stands ("work").
export const SERVICES = [
  { key: "bulk", label: "Bulk", basic: true, kinds: ["waste", "recyclable", "excluded"], blurb: "Haul bulk items off the kerb. Leave the red-flagged ones." },
  { key: "leveling", label: "Leveling", basic: true, kinds: ["dumpster"], blurb: "Bags off the overflowing dumpster, into the ones with room." },
  { key: "valet", label: "Valet Trash", basic: true, kinds: ["valet"], blurb: "Stop, run a cart down the hallway, empty five cans into the dumpster." },
  // Valet with Trash Area Cleanup sold on top: after the hallway the valet
  // walks round the back to the trash enclosure and cleans it. One or the
  // other of these two is on a shift, never both.
  { key: "valet_cleanup", label: "Valet + Trash Area Cleanup", kinds: ["valet"], blurb: "The valet run, then round the back to open up the trash enclosure and clean it.", fresh: true, with: "valet" },
  { key: "trash_out", label: "Trash Out", kinds: ["trashout"], blurb: "A move-out's worth of bags and boxes." },
  { key: "dumpster_staging", label: "Dumpster Staging", kinds: ["compactor"], blurb: "Pull the compactor out for the hauler." },
  { key: "bulk_plus", label: "Bulk Plus", kinds: ["bulkplus"], blurb: "Big subscription bulk piles. Worth a lot, take a lot of room.", fresh: true },
  { key: "pressure_washing", label: "Pressure Washing", kinds: ["wash"], blurb: "Blast the grime off a dumpster pad." },
  { key: "chute_room_mgmt", label: "Chute Room", kinds: ["chute"], blurb: "Empty the full chute cart." },
  { key: "odor_reduction", label: "Odor Reduction", kinds: ["odor"], blurb: "Treat the smelly dumpster." },
  { key: "waste_sorting", label: "Waste Sorting", kinds: ["cardboard"], blurb: "Break down and sort the cardboard." },
  { key: "green_blue_bag", label: "Green/Blue Bag", kinds: ["bluebag"], blurb: "Pick up the sorted recycling bags." },
  { key: "organics_mgmt", label: "Organics", kinds: ["organics"], blurb: "Collect the food-scrap cart." },
];
export const SERVICE_OF = Object.fromEntries(SERVICES.filter((sv) => !sv.with).flatMap((sv) => sv.kinds.map((k) => [k, sv])));
export const SERVICE_PTS = { valet: 150, chute: 70, bluebag: 55, organics: 55, bulkplus: 120, cleanup: 90, wash: 80, odor: 60 };
// Done where they stand; the rest go on the trailer.
export const IN_PLACE = new Set(["valet", "dumpster", "compactor", "cleanup", "wash", "odor"]);
// A valet run: the truck waits at the kerb while the loader works a hallway.
export const VALET_RUN = 10.45;
export const VALET_IN = 1.6; // off the truck and in at the door (the start card is up meanwhile)
export const VALET_INSIDE = 7; // down the hallway; the rest is the dumpster and back
// The hallway has a can outside five doors, some on the left wall and some on
// the right. The loader takes the bag from each as they reach it, by tapping
// the grab button on that can's side.
export const VALET_CANS = 5;
export const VALET_PTS = { can: 20, clean: 50 };
// Which can the loader is at, a given number of seconds into a valet run, and
// how far through their time at it (0 as they set off for it, 1 as they
// leave). Null before the first can and after the last.
export function valetCan(elapsed) {
  const u = (elapsed - VALET_IN) / VALET_INSIDE;
  const slot = 0.92 / VALET_CANS;
  if (u < 0.04 || u >= 0.96) return null;
  const i = Math.min(VALET_CANS - 1, Math.floor((u - 0.04) / slot));
  return { i, k: (u - 0.04 - i * slot) / slot };
}
// Service mini-games. A stop for one of these kinds starts a job: the truck
// waits at the kerb, the loader's phone becomes the job (they play it) and
// the big screen shows it as a pop-out. Once per shift each; after that the
// same kind is an ordinary kerb pickup. `run` is the most it can take, in
// seconds, `intro` the start card; a job done early ends early.
// `n` is how many things there are to clear, `pts` what each pays, `clean`
// the bonus for clearing them all.
export const JOBS = {
  // game: which mini-game plays it (src/shared/jobs). Kinds can share one.
  trashout: { game: "trashout", run: 16, intro: 1.4, n: 12, pts: 15, clean: 100, title: "Trash out", hint: "Swipe the junk out the door, piece by piece", card: "TRASH OUT!" },
  compactor: { game: "staging", run: 12, intro: 1.4, n: 4, pts: 25, clean: 120, title: "Dumpster staging", hint: "Drag the dumpster so all four wheels sit in the outline", card: "STAGE IT!" },
  // After a valet run (Valet + Trash Area Cleanup): the intro is the drive
  // round the back and the walk to the gate; the start card only covers its
  // first part.
  cleanup: { game: "enclosure", run: 22, intro: 7.8, cardFor: 1.3, n: 8, pts: 20, clean: 110, title: "Trash area cleanup", hint: "Swipe the gates open, then flick the trash into the dumpsters", card: "TRASH AREA!" },
  chute: { game: "chuteroom", run: 15, intro: 1.4, n: 7, pts: 20, clean: 110, title: "Chute room", hint: "Swipe away the trash and recycling around the chutes", card: "CHUTE ROOM!" },
  wash: { game: "wash", run: 14, intro: 1.4, n: 6, pts: 20, clean: 100, title: "Pressure washing", hint: "Aim the wand at each stain and hold it there", card: "PRESSURE WASH!" },
  odor: { game: "odor", run: 13, intro: 1.4, n: 6, pts: 20, clean: 100, title: "Odor reduction", hint: "Hold the sprayer on each stink cloud", card: "ODOR CONTROL!" },
  cardboard: { game: "sorting", run: 14, intro: 1.4, n: 8, pts: 15, clean: 100, title: "Waste sorting", hint: "Drag each item to Trash, Recycling or Organics", card: "SORT IT!" },
  bluebag: { game: "bluebag", run: 18, intro: 1.4, n: 8, pts: 15, clean: 100, title: "Green/Blue bag", hint: "Flick each bag to the right bin: blue, green or black", card: "BAG SORT!" },
  organics: { game: "organics", run: 11, intro: 1.4, n: 6, pts: 20, clean: 100, title: "Organics", hint: "Tap out everything in the cart that isn't food", card: "ORGANICS!" },
};
export const JOB_MISS = 10; // what a wrong move costs (a bag in the wrong bin, a tap on food)
export const JOB_END = 0.9; // seconds to see it finished before the truck goes

// How many of the rotating services join the basics on one shift.
export const ROTATING = [5, 6];

// The services a shift starts with in the lobby; the crew can toggle any.
export const DEFAULT_SERVICES = ["valet_cleanup", "trash_out", "dumpster_staging", "chute_room_mgmt", "odor_reduction"];

// The demo route (?demo): the basics and these four services only, and the
// valet run and four mini-games put on every street of the property they
// belong to until each has been played (anything missed comes up again at
// the last property).
export const DEMO = {
  services: ["trash_out", "dumpster_staging", "chute_room_mgmt", "odor_reduction"],
  must: { garden: ["trashout", "odor"], luxury: ["valet", "compactor"], urban: ["chute"] },
};

// The bulk catalog. Each catalog type has the looks a crew actually meets on
// the kerb; `w` is how often it turns up within its category.
export const CATALOG = {
  waste: [
    { type: "Box Spring", yards: 2, w: 3, looks: ["box spring"] },
    { type: "Mattress", yards: 2, w: 5, looks: ["mattress"] },
    { type: "Couch/Sofa", yards: 3, w: 5, looks: ["couch", "sectional", "loveseat"] },
    { type: "Large Furniture", yards: 2.5, w: 4, looks: ["dresser", "armoire", "dining table", "desk", "entertainment center"] },
    { type: "Small Furniture", yards: 1, w: 4, looks: ["armchair", "nightstand", "end table", "bookshelf", "office chair"] },
    { type: "Small Items", yards: 0.5, w: 3, looks: ["lamp", "rolled rug", "toy bin", "bagged junk"] },
    { type: "Electronics", yards: 1, w: 3, looks: ["TV", "monitor", "desktop PC"] },
    { type: "Misc Bulk", yards: 1.5, w: 3, looks: ["grill", "bike", "treadmill", "patio set"] },
  ],
  recyclable: [
    { type: "Washer/Dryer", yards: 2, w: 3, looks: ["washer", "dryer"] },
    { type: "Water Heater", yards: 1.5, w: 2, looks: ["water heater"] },
    { type: "Refrigerator", yards: 2.5, w: 3, looks: ["fridge"] },
    { type: "Stove", yards: 1.5, w: 2, looks: ["stove"] },
    { type: "Microwave", yards: 0.5, w: 2, looks: ["microwave"] },
    { type: "Dishwasher", yards: 1, w: 2, looks: ["dishwasher"] },
    { type: "Metal Scrap", yards: 1, w: 2, looks: ["bed frame", "metal shelving"] },
  ],
  // Excluded items stay on the kerb: the crew logs them with a photo for a quote.
  excluded: [
    { type: "Tires", w: 3, looks: ["tires"] },
    { type: "Paint", w: 3, looks: ["paint cans"] },
    { type: "Oil", w: 2, looks: ["oil jugs"] },
    { type: "Chemicals", w: 2, looks: ["chemical drum"] },
    { type: "Batteries", w: 2, looks: ["car batteries"] },
    { type: "Light Bulbs", w: 1, looks: ["fluorescent tubes"] },
    { type: "Biohazard", w: 1, looks: ["biohazard bag"] },
    { type: "Construction Waste", w: 2, looks: ["drywall and lumber"] },
    { type: "Loose Trash", w: 2, looks: ["loose trash"] },
    { type: "Excessive Bulk Trash", w: 1, looks: ["junk mountain"] },
  ],
};

export const TRAILERS = [14, 20, 30]; // cubic yards

export const RESIDENTS = [
  "Dana R. · Bldg 2", "Luis M. · 4C", "Priya S. · 3A", "Marcus T. · 1F", "Grace L. · 12D", "Omar K. · 3E",
  "Hannah W. · 1408", "Theo B. · 902", "Rosa G. · Bldg 7", "Kenji N. · 2211", "Ava P. · 4F",
  "Property manager", "Leasing office", "Maintenance lead",
];

// q is the reply quality: best, ok or bad. A best reply with callback adds a
// return pickup the dispatcher can route to.
export const COMPLAINTS = {
  missed: [
    {
      svc: "bulk",
      text: "The couch by {area} is still sitting there.",
      replies: [
        { text: "So sorry! Our crew is swinging back for it now.", q: "best", callback: true },
        { text: "It'll go on the next bulk day.", q: "ok" },
        { text: "Maybe someone will want a free couch?", q: "bad" },
      ],
    },
    {
      svc: "trash_out",
      text: "You passed our move-out trash at {area}.",
      replies: [
        { text: "That's on us. We're turning around for it.", q: "best", callback: true },
        { text: "I've added it to the service report.", q: "ok" },
        { text: "Trash outs cost extra, right?", q: "bad" },
      ],
    },
    {
      svc: "dumpster_staging",
      text: "The hauler comes at 6 and our compactor wasn't pulled.",
      replies: [
        { text: "Sorry! A crew is heading back to pull it before 6.", q: "best", callback: true },
        { text: "I'll flag it for tomorrow's route.", q: "ok" },
        { text: "The hauler can wait.", q: "bad" },
      ],
    },
    {
      svc: "waste_sorting",
      text: "Cardboard is still piled up at {area}.",
      replies: [
        { text: "We'll come back and break it all down now.", q: "best", callback: true },
        { text: "I'll let the crew lead know.", q: "ok" },
        { text: "Cardboard is pretty light, it'll blow away.", q: "bad" },
      ],
    },
    {
      svc: "valet",
      text: "Our valet's cart is still full at {area}.",
      replies: [
        { text: "Sorry! The truck is coming back for those bags now.", q: "best", callback: true },
        { text: "I'll tell the valet supervisor.", q: "ok" },
        { text: "The valet can carry them to the dumpster.", q: "bad" },
      ],
    },
    {
      svc: "valet_cleanup",
      text: "The trash enclosure at {area} is still a mess.",
      replies: [
        { text: "That's on us. We're heading back to clean it now.", q: "best", callback: true },
        { text: "It's on this week's cleanup list.", q: "ok" },
        { text: "Residents made the mess, not us.", q: "bad" },
      ],
    },
  ],
  damage: [
    {
      text: "Your truck just clipped a car at {area}.",
      replies: [
        { text: "I'm so sorry. I'm opening a claim with photos now.", q: "best" },
        { text: "I'll pass it to the crew lead.", q: "ok" },
        { text: "Pretty sure that dent was already there.", q: "bad" },
      ],
    },
    {
      text: "The trailer knocked over our cones at {area}.",
      replies: [
        { text: "Thanks for telling us. The crew is resetting them.", q: "best" },
        { text: "We'll look into it.", q: "ok" },
        { text: "Cones are basically suggestions.", q: "bad" },
      ],
    },
  ],
  ped: [
    {
      text: "Your truck nearly ran me over at {area}!",
      replies: [
        { text: "I'm so sorry. Are you OK? I'm reporting this to our safety lead now.", q: "best" },
        { text: "I'll remind the driver to slow down.", q: "ok" },
        { text: "You should look both ways.", q: "bad" },
      ],
    },
  ],
  ambient: [
    {
      text: "We got an overfill fee from the hauler again.",
      replies: [
        { text: "Let's add leveling before every haul to stop those.", q: "best" },
        { text: "I'll look at your invoice.", q: "ok" },
        { text: "Fees happen.", q: "bad" },
      ],
    },
    {
      text: "Can you take a mattress this week?",
      replies: [
        { text: "Yes! Set it at the bulk area and we'll grab it.", q: "best" },
        { text: "Check the bulk rules in the resident app.", q: "ok" },
        { text: "Just leave it in the hallway.", q: "bad" },
      ],
    },
    {
      text: "Where do old paint cans go?",
      replies: [
        { text: "Not in bulk. Here's the hazardous drop-off site.", q: "best" },
        { text: "Look up hazardous waste days.", q: "ok" },
        { text: "Toss them in the dumpster.", q: "bad" },
      ],
    },
    {
      text: "Unit 1408 moves out Friday. Can you do a trash out?",
      replies: [
        { text: "Absolutely. We'll clear the unit Friday afternoon.", q: "best" },
        { text: "Send us a work order.", q: "ok" },
        { text: "Tell them to take it with them.", q: "bad" },
      ],
    },
    {
      text: "The chute room smells terrible.",
      replies: [
        { text: "Our crew will clean and sanitize it today.", q: "best" },
        { text: "I'll note it for the next visit.", q: "ok" },
        { text: "It's a trash room.", q: "bad" },
      ],
    },
    {
      text: "Your truck is blocking the garage entrance.",
      replies: [
        { text: "Sorry! We're moving it right now.", q: "best" },
        { text: "We'll be out in a few minutes.", q: "ok" },
        { text: "Park somewhere else today.", q: "bad" },
      ],
    },
    {
      text: "Can we add a second bulk day before move-out season?",
      replies: [
        { text: "Yes, I'll add a second weekly visit for the season.", q: "best" },
        { text: "I'll ask the account manager.", q: "ok" },
        { text: "One day is plenty.", q: "bad" },
      ],
    },
    {
      text: "There are paint cans and tires by the dumpster. Can you take them?",
      replies: [
        { text: "Those are excluded items. We've photographed them and will send a quote.", q: "best" },
        { text: "We can't take those.", q: "ok" },
        { text: "Just throw them in the dumpster.", q: "bad" },
      ],
    },
    {
      text: "Do you recycle old washers and fridges?",
      replies: [
        { text: "Yes! Appliances go to metal recycling, not the landfill.", q: "best" },
        { text: "They go with bulk.", q: "ok" },
        { text: "Everything goes to the same place.", q: "bad" },
      ],
    },
    {
      text: "Someone left a TV next to the dumpster.",
      replies: [
        { text: "Thanks! Electronics go with bulk, we'll take it.", q: "best" },
        { text: "We'll get it next time.", q: "ok" },
        { text: "Leave it, maybe someone wants it.", q: "bad" },
      ],
    },
  ],
};

// How much kerb each pickup takes up, in metres: the longer side of its model
// as the driver sees it. The loader's timing meter is sized from this, so a
// lamp needs a sharper grab than a sectional. Measured from the models.
export const FOOTPRINT = {
  "box spring": 1.4, mattress: 1.4, couch: 2.1, sectional: 2.4, loveseat: 1.6, dresser: 1.2, armoire: 1.9, "dining table": 1.7, desk: 1.5,
  "entertainment center": 0.7, armchair: 0.8, nightstand: 0.5, "end table": 0.7, bookshelf: 1.2, "office chair": 1, lamp: 0.6, "rolled rug": 2,
  "toy bin": 0.8, "bagged junk": 1.4, TV: 0.8, monitor: 0.7, "desktop PC": 0.9, grill: 1.1, bike: 1.7, treadmill: 1.8, "patio set": 1.9,
  washer: 1.2, dryer: 1.2, "water heater": 1.2, fridge: 1.3, stove: 1.2, microwave: 1.1, dishwasher: 1.2, "bed frame": 2, "metal shelving": 1.4,
  trashout: 1.5, cardboard: 1.3, dumpster: 2.4, compactor: 4.2, callback: 2,
  valet: 3, chute: 1.2, bluebag: 1.2, organics: 0.8, bulkplus: 2.8, cleanup: 3.2, wash: 3, odor: 2.4,
};
