import { formatMoney } from "./money";

const unavailableValues = new WeakMap<HTMLInputElement, number>();
const sliderDisplays = new WeakMap<HTMLInputElement, HTMLSpanElement>();

export function installSlider(input: HTMLInputElement) {
  const wrapper = document.createElement("span");
  wrapper.className = "numeric-slider";
  const captions = document.createElement("span");
  captions.className = "slider-captions";
  captions.setAttribute("aria-hidden", "true");
  input.before(wrapper);
  wrapper.append(input, captions);
  sliderDisplays.set(input, captions);
  input.addEventListener("input", () => updateSlider(input));
  input.addEventListener("change", () => updateSlider(input));
  updateSlider(input);
}

function updateSlider(input: HTMLInputElement) {
  const captions = sliderDisplays.get(input);
  if (!captions) return;
  const money = input.id === "startingBudget" || input.id === "directiveBudget";
  const format = (value: string) =>
    money ? formatMoney(Number(value)) : Number(value).toLocaleString();
  if (money) input.title = input.valueAsNumber.toLocaleString();
  captions.replaceChildren(
    format(input.min),
    Object.assign(document.createElement("strong"), {
      textContent: format(input.value),
    }),
    format(input.max),
  );
}

export function setSliderValue(
  input: HTMLInputElement,
  value: string | number,
) {
  input.value = String(value);
  updateSlider(input);
}

/** Show an unavailable amount as zero when funds cannot meet the minimum. */
export function setSliderBounds(
  input: HTMLInputElement,
  minimum: number,
  maximum: number,
) {
  const available = Math.floor(maximum) >= minimum;
  const min = available ? minimum : 0;
  const max = available ? Math.floor(maximum) : 0;
  if (
    input.min === String(min) &&
    input.max === String(max) &&
    input.disabled === !available
  )
    return;
  if (!available && !input.disabled)
    unavailableValues.set(input, input.valueAsNumber);
  const value = unavailableValues.get(input) ?? input.valueAsNumber;
  if (available) unavailableValues.delete(input);
  input.min = String(min);
  input.max = String(max);
  input.disabled = !available;
  setSliderValue(input, Math.max(min, Math.min(max, value)));
}

const prefixes = [
  "Aurora",
  "Silver",
  "Nova",
  "Cobalt",
  "Amber",
  "Crystal",
  "Jade",
  "Copper",
  "Starlight",
  "Ember",
  "Solstice",
  "Verdant",
];
const citySuffixes = [
  "Bay",
  "Haven",
  "Point",
  "Reach",
  "Harbor",
  "Ridge",
  "Valley",
  "Crossing",
  "Springs",
  "Landing",
];
const areaSuffixes = [
  "District",
  "Quarter",
  "Heights",
  "Terrace",
  "Commons",
  "Gardens",
  "Park",
  "Junction",
];

export function installRandomName(input: HTMLInputElement, district = false) {
  const wrapper = document.createElement("span");
  wrapper.className = "random-name-field";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "random-name-button";
  button.title = "Random name";
  button.setAttribute(
    "aria-label",
    district ? "Random district name" : "Random settlement name",
  );
  const icon = document.createElement("img");
  icon.src = "/ui-icons/dices.png";
  icon.alt = "";
  icon.className = "ui-icon";
  button.append(icon, "Random");
  input.before(wrapper);
  wrapper.append(input, button);
  button.onclick = () => {
    const suffixes = district ? areaSuffixes : citySuffixes;
    const names = prefixes.flatMap((prefix) =>
      suffixes.map((suffix) => prefix + " " + suffix),
    );
    const alternatives = names.filter((name) => name !== input.value);
    input.value = alternatives[Math.floor(Math.random() * alternatives.length)];
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };
}
