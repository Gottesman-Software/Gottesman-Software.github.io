// Plain, playful explanations of the terms the game uses.
export const GLOSSARY = [
  {
    term: "Photon",
    text: "One particle of light, and the smallest amount of light there is. That is you. You cannot be cut in half, but you can be in two places at once, which is stranger.",
  },
  {
    term: "Waveguide",
    text: "A hair-thin glass road etched into the chip. Light follows it round bends the way water follows a pipe.",
  },
  {
    term: "Mode",
    text: "Physicist for “lane”. A chip with six waveguides gives the photon six modes to be in.",
  },
  {
    term: "Beam splitter",
    text: "A spot where two waveguides run so close together that light can hop across. A 50:50 splitter leaves the photon in both lanes at once.",
  },
  {
    term: "Interferometer (MZI)",
    text: "Two beam splitters with a heater between them. Named after Mach and Zehnder, it is the railway switch of a photonic chip: the phase decides which track the light leaves on.",
  },
  {
    term: "Phase (θ)",
    text: "Where a light wave is in its wiggle. Shift it by π and crest becomes trough. Changing the phase moves no light by itself; it changes what happens the next time two paths meet.",
  },
  {
    term: "Heater",
    text: "The gold strip over a waveguide. Warm glass slows light a touch, and that delay is the phase. Every “flip” in the game is a tiny hotplate being turned up.",
  },
  {
    term: "Superposition",
    text: "Being in several waveguides at once until something measures you. Not “secretly in one of them”: the interference circuits only work because it really is both.",
  },
  {
    term: "Interference",
    text: "When two paths meet again, their waves add up or cancel. Tune the phases well and all the light comes out of one port and none out of the other.",
  },
  {
    term: "Straight and cross",
    text: "The two clean settings of an interferometer. Straight (θ = 0): stay in your lane. Cross (θ = π): swap with your neighbour.",
  },
  {
    term: "Loss",
    text: "A rough or leaky stretch of waveguide, shown in red, where light escapes. Too much of it and the photon never arrives. Loss is the main enemy of photonic quantum computers.",
  },
  {
    term: "Drift",
    text: "Heaters warm their neighbours and rooms change temperature, so a setting does not always stay put. Pink interferometers are the ones that wander.",
  },
  {
    term: "Pump pulse",
    text: "A flash of laser light that feeds energy into the chip. In the game it tops up your brightness; on real chips it is how photons get made in the first place.",
  },
  {
    term: "Detector",
    text: "The finish line. A superconducting wire so cold and so sensitive that a single photon makes it click.",
  },
  {
    term: "Shot",
    text: "One photon sent through and one click recorded. A single shot tells you little, so experiments repeat thousands. The interference circuits send a hundred and count.",
  },
];
