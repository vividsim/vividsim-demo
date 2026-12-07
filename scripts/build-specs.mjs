// Generates specs/<lab>/<id>.json. Run: node scripts/build-specs.mjs
// The JSON files are the library. They are validated by scripts/specs.test.ts and imported by staff in /admin/library.
// Units: millimetres. Cylinders stand along y; rotate [0,0,90] lays them along x.
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "specs");
const out = [];
const P = (name, shape, o = {}) => ({ name, shape, at: [0, 0, 0], color: "#cccccc", layer: 0, ...o });
const pin = (name, x, y, z, polarity) => ({ name, at: [x, y, z], ...(polarity ? { polarity } : {}) });
const ed = (key, label, unit, min, max, extra = {}) => ({ key, label, unit, min, max, ...extra });
const add = (labType, spec) => out.push({ labType, schemaVersion: 1, editable: [], pins: [], status: "verified", ...spec });
const leads = (len = 14, y = 0) => [
  P("Lead A", "cylinder", { radius: 0.6, height: len, at: [-len / 2 - 6, y, 0], rotate: [0, 0, 90], color: "#b8b8b8", metal: 0.9, layer: 0, description: "A thin metal lead that connects the part to the circuit." }),
  P("Lead B", "cylinder", { radius: 0.6, height: len, at: [len / 2 + 6, y, 0], rotate: [0, 0, 90], color: "#b8b8b8", metal: 0.9, layer: 0 }),
];

/* ===================== ELECTRONICS ===================== */
add("electronics", {
  id: "resistor", kind: "component", name: "Resistor", category: "Passive", subtitle: "1 kΩ",
  parts: [
    P("Body", "cylinder", { radius: 3, height: 14, rotate: [0, 0, 90], color: "#d9b38c", layer: 1, description: "A ceramic body with a carbon or metal film that resists current." }),
    P("Band 1", "cylinder", { radius: 3.2, height: 1.6, at: [-4.5, 0, 0], rotate: [0, 0, 90], color: "#7b3f00", layer: 2 }),
    P("Band 2", "cylinder", { radius: 3.2, height: 1.6, at: [-1.5, 0, 0], rotate: [0, 0, 90], color: "#111111", layer: 2 }),
    P("Band 3", "cylinder", { radius: 3.2, height: 1.6, at: [1.5, 0, 0], rotate: [0, 0, 90], color: "#d62d20", layer: 2, description: "The coloured bands encode the resistance value." }),
    P("Band 4", "cylinder", { radius: 3.2, height: 1.6, at: [5, 0, 0], rotate: [0, 0, 90], color: "#d4af37", layer: 2 }),
    ...leads(),
  ],
  pins: [pin("a", -20, 0, 0), pin("b", 20, 0, 0)],
  model: { type: "resistor", resistance: 1000, ratedPowerW: 0.25 },
  editable: [ed("resistance", "Resistance", "Ω", 1, 10000000, { series: "E12", log: true }), ed("ratedPowerW", "Power rating", "W", 0.05, 10, { step: 0.05 })],
  info: { summary: "Limits current and divides voltage. Its resistance is the ratio of voltage across it to current through it.", uses: ["Limiting current through an LED", "Voltage dividers", "Pull-up and pull-down resistors", "Setting gain and time constants"], howItWorks: "Resistance turns electrical energy into heat. Ohm's law gives V = I × R. Power dissipated is P = I² × R, and the part burns out if that exceeds its rating.", howToUse: "Place it in series with the part whose current you want to limit. Check the power rating when the current is high." },
});
add("electronics", {
  id: "capacitor", kind: "component", name: "Capacitor", category: "Passive", subtitle: "1 µF",
  parts: [
    P("Dielectric body", "cylinder", { radius: 5, height: 3, color: "#e6a23c", layer: 1, description: "A ceramic disc with two plates on either side that stores charge." }),
    P("Coating", "sphere", { radius: 5.2, at: [0, 3, 0], color: "#e08a1e", layer: 2 }),
    P("Lead A", "cylinder", { radius: 0.6, height: 14, at: [-2.5, -8, 0], color: "#b8b8b8", metal: 0.9 }),
    P("Lead B", "cylinder", { radius: 0.6, height: 14, at: [2.5, -8, 0], color: "#b8b8b8", metal: 0.9 }),
  ],
  pins: [pin("a", -2.5, -15, 0), pin("b", 2.5, -15, 0)],
  model: { type: "capacitor", capacitance: 0.000001, maxVoltage: 50, esr: 0.01 },
  editable: [ed("capacitance", "Capacitance", "µF", 1e-12, 0.001, { log: true, series: "E6", displayScale: 1e6 }), ed("maxVoltage", "Voltage rating", "V", 6, 500)],
  info: { summary: "Stores energy in an electric field. It blocks steady DC but passes changes.", uses: ["Smoothing and decoupling power rails", "Timing with a resistor", "Filtering signals", "Blocking DC between stages"], howItWorks: "Charge builds on the plates as voltage rises. Current through it is I = C × dV/dt, so a steady voltage draws no current.", howToUse: "Pair it with a resistor to build an RC circuit and watch the voltage rise on the oscilloscope. Stay below the voltage rating." },
});
add("electronics", {
  id: "electrolytic-capacitor", kind: "component", name: "Electrolytic capacitor", category: "Passive", subtitle: "100 µF",
  parts: [
    P("Can", "cylinder", { radius: 6, height: 13, at: [0, 6.5, 0], color: "#1f3a5f", layer: 1, description: "An aluminium can holding foil plates soaked in electrolyte." }),
    P("Polarity stripe", "box", { size: [1.5, 11, 3], at: [-5.8, 6.5, 0], color: "#d9d9d9", layer: 2, description: "The stripe marks the negative lead. Connecting it backwards can destroy the part." }),
    P("Top vent", "cylinder", { radius: 6.1, height: 0.6, at: [0, 13.2, 0], color: "#8a8f98", metal: 0.7, layer: 3 }),
    P("Lead +", "cylinder", { radius: 0.6, height: 12, at: [2.5, -6, 0], color: "#b8b8b8", metal: 0.9 }),
    P("Lead -", "cylinder", { radius: 0.6, height: 12, at: [-2.5, -6, 0], color: "#b8b8b8", metal: 0.9 }),
  ],
  pins: [pin("+", 2.5, -12, 0, "+"), pin("-", -2.5, -12, 0, "-")],
  model: { type: "electrolytic", capacitance: 0.0001, maxVoltage: 25, esr: 0.1 },
  editable: [ed("capacitance", "Capacitance", "µF", 1e-7, 0.01, { log: true, series: "E6", displayScale: 1e6 }), ed("maxVoltage", "Voltage rating", "V", 6, 100)],
  info: { summary: "A large-value polarised capacitor. It must be connected the right way round.", uses: ["Power supply smoothing", "Audio coupling", "Energy storage for short bursts"], howItWorks: "A very thin oxide layer on aluminium foil forms the dielectric, giving high capacitance in a small can. Reverse voltage breaks the oxide down and the part fails.", howToUse: "Connect + to the more positive side. Choose a voltage rating comfortably above the supply." },
});
add("electronics", {
  id: "inductor", kind: "component", name: "Inductor", category: "Passive", subtitle: "1 mH",
  parts: [
    P("Core", "torus", { radius: 8, tube: 3.5, at: [0, 4, 0], color: "#3b3b3b", layer: 1, description: "A ferrite ring concentrates the magnetic field." }),
    P("Winding", "torus", { radius: 8, tube: 4.4, at: [0, 4, 0], color: "#c27a3b", metal: 0.6, opacity: 0.85, layer: 2, description: "Turns of copper wire. More turns means more inductance." }),
    P("Lead A", "cylinder", { radius: 0.6, height: 10, at: [-8, -4, 0], color: "#b8b8b8", metal: 0.9 }),
    P("Lead B", "cylinder", { radius: 0.6, height: 10, at: [8, -4, 0], color: "#b8b8b8", metal: 0.9 }),
  ],
  pins: [pin("a", -8, -9, 0), pin("b", 8, -9, 0)],
  model: { type: "inductor", inductance: 0.001, ratedCurrentA: 1, dcr: 0.1 },
  editable: [ed("inductance", "Inductance", "mH", 1e-6, 1, { log: true, displayScale: 1000 }), ed("ratedCurrentA", "Current rating", "A", 0.05, 10, { step: 0.05 })],
  info: { summary: "Stores energy in a magnetic field and resists changes in current.", uses: ["Filtering", "Switching power supplies", "Tuned circuits"], howItWorks: "A changing current creates a changing magnetic field that induces a voltage opposing the change: V = L × dI/dt.", howToUse: "Put it in series with a resistor and switch a source on. Current ramps up gradually instead of jumping." },
});
for (const [id, color, hex, vf] of [["led-red", "red", "#e02424", 2.0], ["led-green", "green", "#22c55e", 2.1], ["led-blue", "blue", "#2563eb", 3.0], ["led-yellow", "yellow", "#facc15", 2.1], ["led-white", "white", "#f1f5f9", 3.1]]) {
  const nm = color[0].toUpperCase() + color.slice(1);
  add("electronics", {
    id, kind: "component", name: `${nm} LED`, category: "Semiconductor", subtitle: "20 mA",
    parts: [
      P("Lens dome", "sphere", { radius: 5, at: [0, 8, 0], color: hex, opacity: 0.8, layer: 3, description: "The clear epoxy dome shapes and spreads the light." }),
      P("Lens base", "cylinder", { radius: 5, height: 8, at: [0, 4, 0], color: hex, opacity: 0.8, layer: 3 }),
      P("Rim", "cylinder", { radius: 5.8, height: 1.2, at: [0, 0.6, 0], color: hex, opacity: 0.9, layer: 2, description: "The flat edge on the rim marks the cathode side." }),
      P("Anvil and post", "box", { size: [2, 5, 0.6], at: [2, 3, 0], color: "#9aa0a6", metal: 0.8, layer: 1, description: "The larger metal piece is the cathode and holds the chip." }),
      P("Lead A (anode)", "cylinder", { radius: 0.6, height: 16, at: [-2.5, -8, 0], color: "#b8b8b8", metal: 0.9 }),
      P("Lead K (cathode)", "cylinder", { radius: 0.6, height: 14, at: [2.5, -7, 0], color: "#b8b8b8", metal: 0.9 }),
    ],
    pins: [pin("A", -2.5, -16, 0, "+"), pin("K", 2.5, -14, 0, "-")],
    model: { type: "led", forwardVoltage: vf, ratedCurrentA: 0.02, burnFactor: 3, color },
    editable: [ed("ratedCurrentA", "Rated current", "mA", 0.005, 0.1, { step: 0.005, displayScale: 1000 })],
    info: { summary: `A ${color} light-emitting diode. It lights when current flows from anode to cathode and is destroyed by too much current.`, uses: ["Indicator lights", "Displays", "Lighting"], howItWorks: "Current across the junction releases energy as light. The forward voltage is nearly constant, so the current must be limited by a series resistor.", howToUse: `Always add a series resistor. R = (supply − ${vf}) ÷ 0.02 gives a safe value for a 20 mA LED.` },
  });
}
add("electronics", {
  id: "diode", kind: "component", name: "Diode", category: "Semiconductor", subtitle: "1N4007",
  parts: [
    P("Body", "cylinder", { radius: 2.5, height: 9, rotate: [0, 0, 90], color: "#222222", layer: 1, description: "A black plastic body around the silicon junction." }),
    P("Cathode band", "cylinder", { radius: 2.7, height: 1.6, at: [3.2, 0, 0], rotate: [0, 0, 90], color: "#e5e5e5", layer: 2, description: "The silver band marks the cathode." }),
    ...leads(14),
  ],
  pins: [pin("A", -20, 0, 0, "+"), pin("K", 20, 0, 0, "-")],
  model: { type: "diode", forwardVoltage: 0.7, ratedCurrentA: 1, maxReverseVoltage: 1000 },
  editable: [ed("ratedCurrentA", "Current rating", "A", 0.1, 10, { step: 0.1 })],
  info: { summary: "Lets current flow one way only, from anode to cathode.", uses: ["Rectifying AC to DC", "Protecting circuits from reversed supplies", "Blocking back-flow"], howItWorks: "A p-n junction conducts when forward biased past about 0.7 V and blocks when reversed, until breakdown.", howToUse: "Point the banded end toward the more negative side. Compare current in both directions." },
});
add("electronics", {
  id: "zener-diode", kind: "component", name: "Zener diode", category: "Semiconductor", subtitle: "5.1 V",
  parts: [
    P("Body", "cylinder", { radius: 2, height: 7, rotate: [0, 0, 90], color: "#c97a3a", layer: 1, description: "A glass body around the junction." }),
    P("Cathode band", "cylinder", { radius: 2.2, height: 1.2, at: [2.5, 0, 0], rotate: [0, 0, 90], color: "#111111", layer: 2 }),
    ...leads(14),
  ],
  pins: [pin("A", -17, 0, 0, "+"), pin("K", 17, 0, 0, "-")],
  model: { type: "zener", zenerVoltage: 5.1, ratedPowerW: 0.5, forwardVoltage: 0.7 },
  editable: [ed("zenerVoltage", "Zener voltage", "V", 2.4, 36, { step: 0.1 }), ed("ratedPowerW", "Power rating", "W", 0.25, 5, { step: 0.25 })],
  info: { summary: "Conducts in reverse at a fixed voltage, which makes it a simple voltage reference.", uses: ["Voltage regulation", "Overvoltage clamping", "Reference voltages"], howItWorks: "In reverse bias past its zener voltage the junction conducts and holds the voltage nearly constant.", howToUse: "Connect it in reverse across the load with a series resistor limiting current." },
});
add("electronics", {
  id: "battery-9v", kind: "component", name: "9 V battery", category: "Source", subtitle: "9 V",
  parts: [
    P("Case", "box", { size: [17, 26, 48], at: [0, 13, 0], color: "#1d4ed8", layer: 1, description: "The steel can holds six small cells in series." }),
    P("Label", "plate", { size: [17.4, 12, 49], at: [0, 20, 0], color: "#111827", layer: 2 }),
    P("Positive terminal", "cylinder", { radius: 4, height: 3, at: [0, 27.5, 8], color: "#9aa0a6", metal: 0.9, layer: 3 }),
    P("Negative terminal", "cylinder", { radius: 4.6, height: 3, at: [0, 27.5, -8], color: "#9aa0a6", metal: 0.9, layer: 3 }),
  ],
  pins: [pin("+", 0, 29, 8, "+"), pin("-", 0, 29, -8, "-")],
  model: { type: "battery", voltage: 9, internalResistance: 1.5, maxCurrentA: 0.5 },
  editable: [ed("voltage", "Voltage", "V", 1.5, 24, { step: 0.5 })],
  info: { summary: "A fixed voltage source with some internal resistance, so its voltage sags under heavy load.", uses: ["Powering small circuits", "Studying internal resistance"], howItWorks: "Chemical reactions push charge between the terminals. Internal resistance in series makes the terminal voltage fall as current rises.", howToUse: "Connect + and − to the circuit. A short circuit draws large current and the battery is faulted." },
});
add("electronics", {
  id: "dc-supply", kind: "component", name: "DC power supply", category: "Source", subtitle: "Adjustable",
  parts: [
    P("Housing", "box", { size: [60, 30, 40], at: [0, 15, 0], color: "#475569", layer: 1, description: "A bench supply with an adjustable output." }),
    P("Display", "plate", { size: [24, 8, 1], at: [0, 20, 20.3], color: "#14532d", layer: 2, description: "Shows the set voltage." }),
    P("Knob", "cylinder", { radius: 5, height: 5, at: [14, 18, 22], rotate: [90, 0, 0], color: "#0f172a", layer: 2 }),
    P("Positive socket", "cylinder", { radius: 3, height: 4, at: [-16, 8, 20], rotate: [90, 0, 0], color: "#dc2626", metal: 0.4, layer: 3 }),
    P("Negative socket", "cylinder", { radius: 3, height: 4, at: [-4, 8, 20], rotate: [90, 0, 0], color: "#111111", metal: 0.4, layer: 3 }),
  ],
  pins: [pin("+", -16, 8, 24, "+"), pin("-", -4, 8, 24, "-")],
  model: { type: "dc-source", voltage: 5, internalResistance: 0.05, maxCurrentA: 3 },
  editable: [ed("voltage", "Voltage", "V", 0, 30, { step: 0.1 }), ed("maxCurrentA", "Current limit", "A", 0.1, 10, { step: 0.1 })],
  info: { summary: "An adjustable bench power supply with a stiff output.", uses: ["Powering test circuits", "Sweeping voltage to see how parts respond"], howToUse: "Set the voltage with the inspector before you start the simulation. Raise it gradually when testing limits." },
});
add("electronics", {
  id: "switch", kind: "component", name: "Switch", category: "Control", subtitle: "SPST",
  parts: [
    P("Base", "box", { size: [20, 6, 12], at: [0, 3, 0], color: "#334155", layer: 1, description: "The insulating housing." }),
    P("Contact A", "cylinder", { radius: 1.8, height: 4, at: [-7, 8, 0], color: "#b8b8b8", metal: 0.9, layer: 2 }),
    P("Contact B", "cylinder", { radius: 1.8, height: 4, at: [7, 8, 0], color: "#b8b8b8", metal: 0.9, layer: 2 }),
    P("Lever", "box", { size: [16, 1.5, 3], at: [0, 11, 0], rotate: [0, 0, 12], color: "#dc2626", layer: 3, description: "Closing the lever joins the two contacts so current can flow." }),
  ],
  pins: [pin("a", -7, 10, 0), pin("b", 7, 10, 0)],
  model: { type: "switch", closed: false, onResistance: 0.01 },
  editable: [],
  info: { summary: "Opens or closes a circuit path by hand.", uses: ["Turning loads on and off", "Building logic by hand"], howToUse: "Tap the switch in the lab to toggle it. Open means no current flows." },
});
add("electronics", {
  id: "potentiometer", kind: "component", name: "Potentiometer", category: "Passive", subtitle: "10 kΩ",
  parts: [
    P("Body", "cylinder", { radius: 8, height: 6, at: [0, 3, 0], color: "#2563eb", layer: 1, description: "A resistive track with a sliding contact." }),
    P("Shaft", "cylinder", { radius: 3, height: 10, at: [0, 11, 0], color: "#9aa0a6", metal: 0.8, layer: 2 }),
    P("Knob", "cylinder", { radius: 7, height: 6, at: [0, 19, 0], color: "#0f172a", layer: 3, description: "Turning it moves the wiper along the track." }),
    P("Pin a", "cylinder", { radius: 0.7, height: 8, at: [-5, -4, 0], color: "#b8b8b8", metal: 0.9 }),
    P("Pin w", "cylinder", { radius: 0.7, height: 8, at: [0, -4, 4], color: "#b8b8b8", metal: 0.9 }),
    P("Pin b", "cylinder", { radius: 0.7, height: 8, at: [5, -4, 0], color: "#b8b8b8", metal: 0.9 }),
  ],
  pins: [pin("a", -5, -8, 0), pin("w", 0, -8, 4), pin("b", 5, -8, 0)],
  model: { type: "potentiometer", resistance: 10000, wiper: 0.5, ratedPowerW: 0.5 },
  editable: [ed("wiper", "Wiper position", "", 0, 1, { step: 0.01 }), ed("resistance", "Total resistance", "Ω", 100, 1000000, { series: "E12", log: true })],
  info: { summary: "A variable resistor with three terminals. Used as an adjustable voltage divider.", uses: ["Volume and brightness controls", "Adjustable voltage dividers", "Sensors and calibration"], howItWorks: "The wiper taps along a resistive track. Voltage at the wiper is between the voltages on the two ends, in proportion to its position.", howToUse: "Put the supply across a and b and measure the wiper pin with a voltmeter as you move it." },
});
add("electronics", {
  id: "ground", kind: "component", name: "Ground", category: "Reference", subtitle: "0 V",
  parts: [
    P("Stem", "cylinder", { radius: 0.8, height: 8, at: [0, 4, 0], color: "#374151", layer: 1 }),
    P("Bar 1", "box", { size: [14, 1, 1.5], at: [0, 0.5, 0], color: "#374151", layer: 2 }),
    P("Bar 2", "box", { size: [9, 1, 1.5], at: [0, -1.5, 0], color: "#374151", layer: 2 }),
    P("Bar 3", "box", { size: [4, 1, 1.5], at: [0, -3.5, 0], color: "#374151", layer: 2 }),
  ],
  pins: [pin("g", 0, 8, 0)],
  model: { type: "ground" },
  info: { summary: "The 0 V reference every voltage is measured against.", uses: ["Defining the reference node"], howToUse: "Connect one ground to the negative side of your source. Without a reference some readings are undefined." },
});
add("electronics", {
  id: "bulb", kind: "component", name: "Light bulb", category: "Load", subtitle: "1 W",
  parts: [
    P("Glass", "sphere", { radius: 11, at: [0, 16, 0], color: "#fef9c3", opacity: 0.45, layer: 3, description: "A sealed glass envelope." }),
    P("Filament", "torus", { radius: 4, tube: 0.5, at: [0, 15, 0], color: "#f59e0b", layer: 2, description: "A thin filament that glows when heated by current." }),
    P("Base", "cylinder", { radius: 6, height: 9, at: [0, 4.5, 0], color: "#9aa0a6", metal: 0.8, layer: 1 }),
    P("Contact", "cylinder", { radius: 2.5, height: 2, at: [0, -1, 0], color: "#b8b8b8", metal: 0.9, layer: 1 }),
  ],
  pins: [pin("a", 0, -2, 0), pin("b", 6, 5, 0)],
  model: { type: "bulb", resistance: 100, ratedPowerW: 1 },
  editable: [ed("resistance", "Hot resistance", "Ω", 5, 1000, { log: true }), ed("ratedPowerW", "Power rating", "W", 0.1, 25, { step: 0.1 })],
  info: { summary: "A resistive load that glows brighter as power rises and burns out if overdriven.", uses: ["A visible load", "Comparing series and parallel brightness"], howToUse: "Watch brightness change as you add bulbs in series or parallel." },
});
add("electronics", {
  id: "function-generator", kind: "component", name: "Function generator", category: "Source", subtitle: "1 kHz",
  parts: [
    P("Housing", "box", { size: [60, 24, 40], at: [0, 12, 0], color: "#0f766e", layer: 1, description: "A bench source producing sine, square and triangle waves." }),
    P("Screen", "plate", { size: [26, 9, 1], at: [-8, 16, 20.3], color: "#052e16", layer: 2 }),
    P("Dial", "cylinder", { radius: 5, height: 4, at: [18, 14, 22], rotate: [90, 0, 0], color: "#0f172a", layer: 2 }),
    P("Output +", "cylinder", { radius: 3, height: 4, at: [-16, 6, 20], rotate: [90, 0, 0], color: "#dc2626", metal: 0.4, layer: 3 }),
    P("Output -", "cylinder", { radius: 3, height: 4, at: [-4, 6, 20], rotate: [90, 0, 0], color: "#111111", metal: 0.4, layer: 3 }),
  ],
  pins: [pin("+", -16, 6, 24, "+"), pin("-", -4, 6, 24, "-")],
  model: { type: "function-gen", waveform: "sine", amplitude: 5, frequency: 1000, offset: 0, outputResistance: 50 },
  editable: [ed("amplitude", "Amplitude", "V", 0, 20, { step: 0.1 }), ed("frequency", "Frequency", "Hz", 1, 1000000, { log: true }), ed("offset", "DC offset", "V", -10, 10, { step: 0.1 })],
  info: { summary: "Produces a repeating voltage waveform of chosen shape, amplitude and frequency.", uses: ["Testing filters and amplifiers", "Studying AC behaviour"], howToUse: "Connect its output across a circuit and view the result on the oscilloscope." },
});
for (const [id, name, sum, how] of [
  ["multimeter", "Multimeter", "Measures voltage, current and resistance. In the lab you touch its probes to two points.", "Choose the multimeter tool, then tap two pins to read the voltage between them."],
  ["ammeter", "Ammeter", "Measures the current through a part without disturbing the circuit.", "Tap a part to read the current flowing through it."],
  ["voltmeter", "Voltmeter", "Measures the voltage between two points.", "Tap two pins to read the voltage between them."],
  ["oscilloscope", "Oscilloscope", "Draws how a voltage changes with time.", "Tap two pins and press play to see the trace build up."],
  ["logic-probe", "Logic probe", "Shows whether a point is high or low.", "Tap a pin to see its logic level."],
]) {
  add("electronics", {
    id, kind: "instrument", name, category: "Instrument",
    parts: [
      P("Body", "box", { size: [50, 20, 70], at: [0, 10, 0], color: "#facc15", layer: 1, description: "The instrument housing." }),
      P("Display", "plate", { size: [38, 1, 26], at: [0, 20.5, -12], color: "#1f2937", layer: 2, description: "The readout screen." }),
      P("Dial", "cylinder", { radius: 8, height: 4, at: [0, 22, 20], color: "#111827", layer: 2 }),
    ],
    pins: [], model: { type: id }, info: { summary: sum, uses: ["Taking measurements", "Checking a circuit before and after a change"], howToUse: how },
  });
}

/* ===================== STRUCTURAL ===================== */
add("structural", {
  id: "joint", kind: "component", name: "Joint", category: "Structure", subtitle: "Node",
  parts: [P("Pin", "sphere", { radius: 40, color: "#475569", metal: 0.6, layer: 0, description: "A pinned connection where members meet." })],
  pins: [pin("j", 0, 0, 0)],
  model: { type: "joint" },
  info: { summary: "A node where members meet and loads or supports are attached.", uses: ["Corners of trusses and frames"], howItWorks: "Forces on the joint balance. The solver finds how far each joint moves.", howToUse: "Place joints, then draw members between them." },
});
for (const [id, name, kind, color, sum] of [
  ["support-pin", "Pin support", "pin", "#2563eb", "Holds a joint in place in both directions but lets it rotate."],
  ["support-roller", "Roller support", "roller-x", "#16a34a", "Prevents vertical movement but lets the joint slide sideways."],
  ["support-fixed", "Fixed support", "fixed", "#7c3aed", "Prevents movement in both directions and rotation."],
]) {
  add("structural", {
    id, kind: "component", name, category: "Support",
    parts: [
      P("Wedge", "cone", { radius: 90, height: 140, at: [0, -70, 0], color, layer: 1, description: "The support body." }),
      P("Base plate", "box", { size: [220, 20, 100], at: [0, -150, 0], color: "#64748b", layer: 2, description: "The foundation it is anchored to." }),
    ],
    pins: [pin("base", 0, 0, 0)], model: { type: "support", kind, settlementY: 0 },
    editable: [ed("settlementY", "Settlement", "m", -0.05, 0, { step: 0.001 })],
    info: { summary: sum, uses: ["Anchoring a structure to the ground"], howItWorks: "Supports provide reaction forces. The solver reports them as arrows.", howToUse: "Attach it to a joint with a mate connection." },
  });
}
add("structural", {
  id: "point-load", kind: "component", name: "Point load", category: "Load", subtitle: "1 kN",
  parts: [
    P("Arrow shaft", "cylinder", { radius: 14, height: 200, at: [0, 140, 0], color: "#dc2626", layer: 1, description: "The arrow shows the direction of the force." }),
    P("Arrow head", "cone", { radius: 40, height: 70, at: [0, 25, 0], rotate: [180, 0, 0], color: "#dc2626", layer: 2 }),
  ],
  pins: [pin("base", 0, 0, 0)], model: { type: "load", fx: 0, fy: -1000, mz: 0 },
  editable: [ed("fx", "Horizontal force", "N", -100000, 100000, { step: 100 }), ed("fy", "Vertical force", "N", -100000, 100000, { step: 100 })],
  info: { summary: "A force applied at a joint.", uses: ["Weights", "Wind or vehicle loads"], howItWorks: "Loads enter the stiffness equations at the joint. Negative vertical force pushes down.", howToUse: "Attach it to a joint and set its size in the inspector." },
});
add("structural", {
  id: "strain-gauge", kind: "instrument", name: "Strain gauge", category: "Instrument",
  parts: [P("Foil", "plate", { size: [80, 4, 40], color: "#f59e0b", layer: 1, description: "A foil grid that changes resistance as it stretches." })],
  pins: [], model: { type: "strain-gauge" },
  info: { summary: "Reads stress and strain in a member.", uses: ["Finding the most loaded member"], howToUse: "Pick it, then tap a member." },
});
add("structural", {
  id: "displacement-probe", kind: "instrument", name: "Displacement probe", category: "Instrument",
  parts: [P("Stem", "cylinder", { radius: 12, height: 160, at: [0, 80, 0], color: "#94a3b8", metal: 0.8, layer: 1, description: "A dial gauge that reads how far a joint moves." }), P("Dial", "cylinder", { radius: 45, height: 20, at: [0, 170, 0], color: "#1e293b", layer: 2 })],
  pins: [], model: { type: "displacement-probe" },
  info: { summary: "Reads how far a joint moves under load.", uses: ["Checking deflection limits"], howToUse: "Pick it, then tap a joint." },
});
add("structural", {
  id: "load-cell", kind: "instrument", name: "Load cell", category: "Instrument",
  parts: [P("Body", "box", { size: [100, 40, 40], color: "#64748b", metal: 0.6, layer: 1, description: "A cell that reads the force carried by a member or support." })],
  pins: [], model: { type: "load-cell" },
  info: { summary: "Reads the force carried by a member or support reaction.", uses: ["Checking reactions against hand calculations"], howToUse: "Pick it, then tap a member or support." },
});

/* ===================== MECHANICAL ===================== */
add("mechanical", {
  id: "motor", kind: "component", name: "DC motor", category: "Drive", subtitle: "1500 rpm",
  parts: [
    P("Housing", "cylinder", { radius: 20, height: 45, at: [0, 0, -22], rotate: [90, 0, 0], color: "#475569", metal: 0.5, layer: 1, description: "The motor body holding the windings." }),
    P("End cap", "cylinder", { radius: 21, height: 4, at: [0, 0, -46], rotate: [90, 0, 0], color: "#334155", layer: 2 }),
    P("Output shaft", "cylinder", { radius: 3, height: 22, at: [0, 0, 11], rotate: [90, 0, 0], color: "#cbd5e1", metal: 0.9, layer: 3, description: "The shaft that delivers torque." }),
  ],
  pins: [pin("shaft", 0, 0, 20)],
  model: { type: "motor", speedRpm: 1500, stallTorque: 2, enabled: true, reverse: false },
  editable: [ed("speedRpm", "No-load speed", "rpm", 100, 6000, { step: 50 }), ed("stallTorque", "Stall torque", "N·m", 0.1, 20, { step: 0.1 })],
  info: { summary: "Turns electrical power into rotation. Speed falls as the load torque rises.", uses: ["Driving gear trains", "Studying torque and speed"], howItWorks: "Speed drops linearly from its no-load value to zero at stall torque.", howToUse: "Connect its shaft to a gear or shaft and watch the readouts." },
});
for (const [id, name, teeth, r] of [["gear-12", "Gear 12T", 12, 9], ["gear-20", "Gear 20T", 20, 15], ["gear-30", "Gear 30T", 30, 22.5], ["gear-40", "Gear 40T", 40, 30], ["gear-60", "Gear 60T", 60, 45]]) {
  add("mechanical", {
    id, kind: "component", name, category: "Transmission", subtitle: `${teeth} teeth`,
    parts: [
      P("Gear body", "gear", { radius: r, height: 10, teeth, at: [0, 0, 0], rotate: [90, 0, 0], color: "#b45309", metal: 0.6, layer: 1, description: "Teeth mesh with another gear so motion passes between shafts." }),
      P("Hub", "cylinder", { radius: 4, height: 14, rotate: [90, 0, 0], color: "#cbd5e1", metal: 0.9, layer: 2, description: "The hub is fixed to the shaft." }),
    ],
    pins: [pin("shaft", 0, 0, 0), pin("mesh", r, 0, 0)],
    model: { type: "gear", teeth, module: 1.5, faceWidth: 10, inertia: 0.00001 },
    editable: [ed("module", "Module", "mm", 0.5, 4, { step: 0.5 })],
    info: { summary: `A spur gear with ${teeth} teeth. Meshing two gears changes speed and torque by the ratio of their teeth.`, uses: ["Reducing speed to gain torque", "Reversing direction", "Transmitting power between shafts"], howItWorks: "Speed ratio is −z₁ ÷ z₂. Torque scales inversely, minus about 2% loss per mesh.", howToUse: "Place two gears so their centre distance is (z₁ + z₂) × module ÷ 2, then connect them with a mate." },
  });
}
add("mechanical", {
  id: "shaft", kind: "component", name: "Shaft", category: "Transmission",
  parts: [P("Bar", "cylinder", { radius: 5, height: 80, rotate: [90, 0, 0], color: "#cbd5e1", metal: 0.9, layer: 1, description: "A steel bar that carries torque." })],
  pins: [pin("a", 0, 0, -40), pin("b", 0, 0, 40)], model: { type: "shaft", maxTorque: 50, inertia: 0.00001 },
  editable: [ed("maxTorque", "Torque limit", "N·m", 1, 500)],
  info: { summary: "Joins rotating parts so they turn at the same speed.", uses: ["Connecting gears and motors"], howToUse: "Connect a shaft between two parts with a shaft link." },
});
add("mechanical", {
  id: "pulley", kind: "component", name: "Pulley", category: "Transmission", subtitle: "60 mm",
  parts: [P("Wheel", "cylinder", { radius: 30, height: 12, rotate: [90, 0, 0], color: "#475569", metal: 0.5, layer: 1, description: "A grooved wheel that carries a belt." }), P("Hub", "cylinder", { radius: 5, height: 16, rotate: [90, 0, 0], color: "#cbd5e1", metal: 0.9, layer: 2 })],
  pins: [pin("shaft", 0, 0, 0), pin("belt", 30, 0, 0)], model: { type: "pulley", diameter: 60, inertia: 0.00001 },
  editable: [ed("diameter", "Diameter", "mm", 20, 200, { step: 5 })],
  info: { summary: "Transfers motion between shafts by a belt. Speed ratio equals the diameter ratio.", uses: ["Belt drives", "Speed reduction"], howToUse: "Link two pulleys with a belt connection." },
});
add("mechanical", {
  id: "flywheel", kind: "component", name: "Flywheel", category: "Inertia",
  parts: [P("Disc", "cylinder", { radius: 50, height: 16, rotate: [90, 0, 0], color: "#78350f", metal: 0.6, layer: 1, description: "A heavy disc that stores rotational energy." }), P("Hub", "cylinder", { radius: 6, height: 20, rotate: [90, 0, 0], color: "#cbd5e1", metal: 0.9, layer: 2 })],
  pins: [pin("shaft", 0, 0, 0)], model: { type: "flywheel", inertia: 0.01 },
  editable: [ed("inertia", "Inertia", "kg·m²", 0.0005, 1, { log: true })],
  info: { summary: "Stores energy and smooths out speed changes.", uses: ["Smoothing engine output", "Studying spin-up"], howItWorks: "Kinetic energy is ½ I ω². A large inertia is slow to speed up and slow to stop.", howToUse: "Attach it to a motor shaft and compare spin-up time with and without it." },
});
add("mechanical", {
  id: "load-torque", kind: "component", name: "Load", category: "Load", subtitle: "0.5 N·m",
  parts: [P("Drum", "cylinder", { radius: 18, height: 30, rotate: [90, 0, 0], color: "#7f1d1d", layer: 1, description: "A resisting load such as a pump or conveyor." })],
  pins: [pin("shaft", 0, 0, 0)], model: { type: "load-torque", torque: 0.5, viscous: 0 },
  editable: [ed("torque", "Resisting torque", "N·m", 0, 20, { step: 0.1 })],
  info: { summary: "Applies a resisting torque to a shaft.", uses: ["Loading a motor", "Testing gear overload"], howToUse: "Connect to the output shaft and raise the torque until something overloads." },
});
add("mechanical", {
  id: "bearing", kind: "component", name: "Bearing", category: "Support",
  parts: [P("Outer race", "torus", { radius: 14, tube: 4, rotate: [90, 0, 0], color: "#94a3b8", metal: 0.9, layer: 1, description: "Supports the shaft and reduces friction." }), P("Inner race", "torus", { radius: 8, tube: 2.5, rotate: [90, 0, 0], color: "#cbd5e1", metal: 0.9, layer: 2 })],
  pins: [pin("shaft", 0, 0, 0)], model: { type: "bearing", frictionTorque: 0.01 },
  editable: [ed("frictionTorque", "Friction torque", "N·m", 0, 1, { step: 0.005 })],
  info: { summary: "Supports a rotating shaft and adds a small friction loss.", uses: ["Supporting shafts", "Studying losses"], howToUse: "Attach to a shaft and see how much torque is lost." },
});
add("mechanical", {
  id: "crank-slider", kind: "component", name: "Crank and slider", category: "Linkage",
  parts: [
    P("Crank", "box", { size: [20, 6, 6], at: [10, 0, 0], color: "#b45309", layer: 1, description: "The crank turns a rotation into a push and pull." }),
    P("Rod", "box", { size: [80, 5, 5], at: [60, 0, 8], color: "#94a3b8", metal: 0.7, layer: 2 }),
    P("Slider", "box", { size: [20, 16, 16], at: [100, 0, 8], color: "#334155", layer: 3, description: "The slider moves back and forth in a straight line." }),
  ],
  pins: [pin("shaft", 0, 0, 0)], model: { type: "crank-slider", crankRadius: 20, rodLength: 80 },
  editable: [ed("crankRadius", "Crank radius", "mm", 5, 60), ed("rodLength", "Rod length", "mm", 40, 200)],
  info: { summary: "Converts rotation into back-and-forth motion, like a piston and crank.", uses: ["Engines", "Pumps", "Presses"], howItWorks: "Slider position follows x = r cos θ + √(L² − r² sin² θ). Stroke is twice the crank radius.", howToUse: "Connect the crank pin to a rotating shaft and read the slider position." },
});
add("mechanical", {
  id: "spring-mass", kind: "component", name: "Spring and mass", category: "Dynamics", subtitle: "100 N/m",
  parts: [
    P("Spring", "torus", { radius: 10, tube: 1.5, at: [0, 20, 0], color: "#16a34a", metal: 0.6, layer: 1, description: "Pulls back in proportion to how far it is stretched." }),
    P("Mass", "box", { size: [30, 20, 30], at: [0, -10, 0], color: "#475569", layer: 2, description: "The mass that moves." }),
    P("Anchor", "box", { size: [40, 4, 40], at: [0, 42, 0], color: "#64748b", layer: 3 }),
  ],
  pins: [pin("anchor", 0, 44, 0), pin("shaft", 0, -20, 0)],
  model: { type: "spring-mass", mass: 1, stiffness: 100, damping: 0.5, x0: 0.05 },
  editable: [ed("mass", "Mass", "kg", 0.1, 20, { step: 0.1 }), ed("stiffness", "Stiffness", "N/m", 10, 5000, { log: true }), ed("damping", "Damping", "N·s/m", 0, 20, { step: 0.1 })],
  info: { summary: "A mass on a spring that oscillates. Period depends on mass and stiffness.", uses: ["Vibration", "Suspension"], howItWorks: "Period T = 2π √(m ÷ k). Damping makes the motion die away.", howToUse: "Set the start displacement, press play and compare the period with the formula." },
});
for (const [id, name, model, sum] of [
  ["tachometer", "Tachometer", "tachometer", "Reads rotational speed of a part."],
  ["torque-meter", "Torque meter", "torque-meter", "Reads the torque carried by a shaft or gear."],
  ["force-gauge", "Position gauge", "force-gauge", "Reads the position or travel of a slider."],
]) {
  add("mechanical", { id, kind: "instrument", name, category: "Instrument", parts: [P("Body", "box", { size: [40, 16, 40], at: [0, 8, 0], color: "#facc15", layer: 1, description: "The meter housing." }), P("Dial", "cylinder", { radius: 12, height: 3, at: [0, 17, 0], color: "#111827", layer: 2 })], pins: [], model: { type: model }, info: { summary: sum, uses: ["Checking results against hand calculations"], howToUse: "Pick the meter, then tap the part you want to measure." } });
}

/* ===================== write ===================== */
for (const l of ["electronics", "structural", "mechanical"]) { rmSync(join(root, l), { recursive: true, force: true }); mkdirSync(join(root, l), { recursive: true }); }
for (const s of out) writeFileSync(join(root, s.labType, `${s.id}.json`), JSON.stringify(s, null, 2) + "\n");
console.log(`Wrote ${out.length} specs`);
