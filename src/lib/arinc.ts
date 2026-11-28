export const instruments = [
  {
    id: "altimeter",
    name: "Altímetro",
    label: "203",
    unit: "ft",
    min: 0,
    max: 50000,
    step: 100,
    initial: 12500,
  },
  {
    id: "airspeed",
    name: "Velocímetro",
    label: "206",
    unit: "kt",
    min: 0,
    max: 600,
    step: 1,
    initial: 125,
  },
  {
    id: "verticalSpeed",
    name: "Variómetro",
    label: "212",
    unit: "ft/min",
    min: -6000,
    max: 6000,
    step: 100,
    initial: 0,
  },
  {
    id: "heading",
    name: "Cartilla",
    label: "320",
    unit: "°",
    min: 0,
    max: 359,
    step: 1,
    initial: 270,
  },
  {
    id: "pitch",
    name: "Director de Actitud · Pitch",
    label: "324",
    unit: "°",
    min: -90,
    max: 90,
    step: 1,
    initial: 2,
  },
  {
    id: "roll",
    name: "Director de Actitud · Roll",
    label: "325",
    unit: "°",
    min: -180,
    max: 180,
    step: 1,
    initial: 0,
  },
] as const;

export type Instrument = (typeof instruments)[number];

export type ArincFrame = {
  instrumento: string;
  label_octal: string;
  valor: number;
  palabra_32bit: string;
  hex_code: string;
  estado_arduino: string;
};

export function encodeArincFrame(
  instrument: Instrument,
  value: number,
): Omit<ArincFrame, "estado_arduino"> {
  const labelBits = Number.parseInt(instrument.label, 8)
    .toString(2)
    .padStart(8, "0")
    .split("")
    .reverse()
    .join("");
  const signedData = value < 0 ? 2 ** 19 + value : value;
  const dataBits = signedData.toString(2).padStart(19, "0");
  let word = `${labelBits}00${dataBits}11`;
  const onesInFirst31Bits = [...word].filter((bit) => bit === "1").length;
  word += onesInFirst31Bits % 2 === 0 ? "1" : "0";

  return {
    instrumento: instrument.name,
    label_octal: instrument.label,
    valor: value,
    palabra_32bit: word,
    hex_code: Number.parseInt(word, 2).toString(16).padStart(8, "0").toUpperCase(),
  };
}
