// What a parcel needs, by country. The shop has the last word on every address: these lists only decide what to ask for.
// They follow the shop's guide (https://hatsandstuff.com/llms.txt), which has no list a program can read.
const CODES = `AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC
CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG
GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW
KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI
NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR
SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM
ZW`.split(/\s+/);
const names = new Intl.DisplayNames('en-GB', { type: 'region' });
export const countryName = (code) => (CODES.includes(code) ? names.of(code) : code);
export const COUNTRIES = CODES.map((code) => ({ code, name: names.of(code) })).sort((a, b) => a.name.localeCompare(b.name, 'en'));

const STATE = ['US', 'CA', 'AU', 'BR', 'JP'];
const PHONE = ['KR', 'BR', 'IN', 'AE', 'MX', 'TW', 'BB'];
const PHONE_HELPS = ['JP', 'HK', 'IL', 'CL'];
const CUSTOMS = { KR: 'Personal Customs Clearance Code', BR: 'CPF or CNPJ', MX: 'RFC' };

/** The questions for one country, in order: { key, label, optional }. */
export function fieldsFor(country) {
  const phone = PHONE.includes(country);
  return [
    { key: 'name', label: 'Name' },
    { key: 'line1', label: 'Address' },
    { key: 'line2', label: 'Address, second line', optional: true },
    { key: 'city', label: 'Town or city' },
    ...(STATE.includes(country) ? [{ key: 'state', label: country === 'JP' ? 'Prefecture' : country === 'CA' ? 'Province' : 'State' }] : []),
    { key: 'postcode', label: country === 'US' ? 'ZIP code' : 'Postcode', optional: !['GB', 'US'].includes(country) },
    ...(phone || PHONE_HELPS.includes(country) ? [{ key: 'phone', label: 'Phone, for the carrier', optional: !phone }] : []),
    ...(CUSTOMS[country] ? [{ key: 'customs_id', label: `${CUSTOMS[country]}, for customs`, optional: country === 'MX' }] : []),
    { key: 'email', label: 'Email', optional: true },
    { key: 'gift_message', label: 'Gift message', optional: true },
  ];
}
