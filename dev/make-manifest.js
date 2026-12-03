// The number settings (columns, rows, icon size, countdown size, warning, opacity), where the
// countdown goes and how a boon that is down looks aren't declared: the settings page draws them,
// as sliders (config.js SLIDERS) and as pictures (POSITIONS, DOWN). Which boons say their name
// when they drop is the speaker on each boon's tile there (`speak`).
const settings = [
  {key: "tenths", type: "toggle", label: "Tenths of a second below 10 s", default: true},
  {key: "stacks", type: "toggle", label: "Stack count", default: true},
  {key: "uptime", type: "toggle", label: "Seconds since it came up", default: false},
  {key: "sweep", type: "toggle", label: "Darken the icon as time runs out", default: true},
  {key: "alert-fight", type: "toggle", label: "Alert only in a fight", default: true},
];
const m = {
  id: "darkredbeard.boon-magnifier", name: "Boon Tracker", icon: "footprints", accent: "#5b8c3a", version: "0.15.0", author: "darkredbeard", api: 1,
  permissions: ["combat"], channels: ["darkredbeard.boon-magnifier"],
  windows: [
    {id: "boons", title: "Boon Tracker", entry: "boon.html", description: "your boons, big, with their countdowns",
      icon: "shield", open: true, place: "below-meter"},
    {id: "settings", title: "Boon Tracker", entry: "settings.html", in: "hub", popout: true,
      description: "which boons to track and how they look", settings},
  ],
};
require("fs").writeFileSync(process.argv[2], JSON.stringify(m, null, 2) + "\n");



