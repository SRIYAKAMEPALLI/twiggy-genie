// Rules path: common food requests are parsed in code, so they are instant and need no model.
import * as c from './core.js';

const base = name => name.replace(/ \(.*\)/, '');
const NAMES = [...new Set([...c.dishes.values()].map(d => base(d.name).toLowerCase()))];
const KINDS = { biryani: /biryani/i, paneer: /paneer/i, dosa: /dosa/i, noodle: /noodle/i, chicken: /chicken/i, dessert: /jamun|rasmalai|brownie|custard|chikki/i };
const NUMBERS = { two: 2, three: 3, four: 4, five: 5 };

// Returns null when the message needs the model (edits and follow-ups).
export function quickSearch(user, text) {
  // "1,000" must be read as 1000, not 1.
  const t = text.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1');
  if (/\b(add|yes|swap|make|remove|cancel|track|instead|it)\b/.test(t)) return null;

  // Read only what the user actually said.
  const maxPrice = Number(t.match(/(?:under|below|less than|up ?to|max(?:imum)?|within)\s*(?:₹|rs\.?|inr)?\s*(\d+)(?!\d|\s*min)/)?.[1]) || undefined;
  const maxEta = Number(t.match(/(\d+)\s*min/)?.[1]) || undefined;
  const count = t.match(/\bfor (two|three|four|five|\d)\b|\b(\d{1,2}|two|three|four|five) (?=[a-z]+ ?(biryani|dosa|paneer|rice|curry|noodle|roll|thali))/);
  const quantity = count ? Number(NUMBERS[count[1] ?? count[2]] ?? count[1] ?? count[2]) : 1;
  // A full dish name wins; "chicken biryani" also matches "Hyderabadi Chicken Biryani".
  const phrase = t.match(/\b(chicken|egg|mutton|paneer|veg) (biryani|fried rice)\b/)?.[0];
  const dish = phrase ?? NAMES.filter(n => t.includes(n)).sort((a, b) => b.length - a.length)[0];
  const kind = dish ? undefined : Object.keys(KINDS).find(k => t.includes(k));
  const restaurant = [...c.restaurants.values()].find(r => new RegExp(`\\b${r.name.toLowerCase()}\\b`).test(t));
  // A named restaurant that does not exist in the user's city: say so and order nothing.
  const named = t.match(/\bfrom ([a-z]+(?: [a-z]+)? \d+)\b/)?.[1];
  if (named && restaurant?.city !== user.city) return { options: [], reply: `I could not find "${named}" in ${user.city}. Would you like suggestions from another restaurant?` };
  const cuisine = t.match(/chinese|north indian|south indian|street food/)?.[0];
  const spicy = /spicy/.test(t), light = /\blight\b/.test(t), veg = /\bveg(etarian)?\b/.test(t) && !dish;
  const meal = /\b(lunch|dinner|breakfast|snack|jain)\b/.test(t);
  if (!(maxPrice || maxEta || dish || kind || restaurant || cuisine || spicy || meal)) return null;

  const matches = c.catalog(user).filter(d => (!maxPrice || d.price <= maxPrice) && (!veg || d.veg_type === 'veg')
    && (!spicy || d.spice_level >= 4) && (!light || d.spice_level <= 2) && (!kind || KINDS[kind].test(d.name))
    && (!restaurant || d.restaurant_id === restaurant.id) && (!cuisine || d.cuisine.toLowerCase() === cuisine));
  // If the requested dish is unsafe or unavailable, say so and offer alternatives without adding anything.
  const wanted = dish ? matches.filter(d => d.name.toLowerCase().includes(dish)) : matches;
  const substitute = Boolean(dish) && !wanted.length;
  const pool = substitute ? matches : wanted;
  const inTime = pool.filter(d => !maxEta || d.eta_minutes <= maxEta);
  const ranked = inTime.length ? inTime.sort((a, b) => b.rating - a.rating) : pool.sort((a, b) => a.eta_minutes - b.eta_minutes);
  const options = [...new Map(ranked.map(d => [base(d.name), d]).reverse()).values()].reverse().slice(0, 5);
  if (!options.length) return { options, reply: 'Nothing safe matches that right now. Would you like to try another dish or a higher price?' };

  const intro = substitute ? `Sorry, ${dish} is not available for your city, diet and allergies. You could try one of these:`
    : inTime.length ? 'Here is what I found:' : `Nothing arrives within ${maxEta} minutes. The fastest options are:`;
  const table = ['| Dish | Restaurant | Price | Time |', ...options.map(d => `| ${d.name} | ${d.restaurant} | ₹${d.price} | ${d.eta_minutes} min |`)].join('\n');
  return { options, quantity, maxEta, maxPrice, addable: !substitute && inTime.length > 0, reply: `${intro}\n${table}` };
}
