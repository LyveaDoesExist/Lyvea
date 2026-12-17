import type { NPType, ServantClass, StatKey, Stats } from "./types";

export const CLASSES: ServantClass[] = [
  "Saber",
  "Archer",
  "Lancer",
  "Rider",
  "Caster",
  "Assassin",
  "Berserker",
];

export interface ClassInfo {
  base: Stats;
  np: number; // NP rank 1..5
  th: string; // Thai flavour name
  passive: string; // passive name
  passiveDesc: string;
  hint: string; // what observers notice (used when class gets revealed)
}

export const CLASS_INFO: Record<ServantClass, ClassInfo> = {
  Saber: {
    base: { str: 4, end: 3, agi: 3, mana: 2, luck: 2 },
    np: 4,
    th: "อัศวินดาบ",
    passive: "ต้านทานเวท",
    passiveDesc: "ไม้ตายและเวทของศัตรูทำดาเมจใส่ลดลง 3",
    hint: "ถือดาบ ท่วงท่าแบบนักรบผู้สูงศักดิ์",
  },
  Archer: {
    base: { str: 3, end: 2, agi: 3, mana: 2, luck: 3 },
    np: 4,
    th: "นักแม่นธนู",
    passive: "ปฏิบัติการอิสระ",
    passiveDesc: "ตีโดน +2 และถ้ามาสเตอร์ตาย จะอยู่ต่อได้ 4 เฟสแทน 2",
    hint: "โจมตีจากระยะไกล สายตาคมกริบ",
  },
  Lancer: {
    base: { str: 3, end: 3, agi: 5, mana: 1, luck: 1 },
    np: 3,
    th: "ทวนศึก",
    passive: "ยื้อการต่อสู้",
    passiveDesc: "ครั้งแรกที่ HP จะหมด จะรอดด้วย HP 1",
    hint: "อาวุธด้ามยาว ความเร็วน่ากลัว",
  },
  Rider: {
    base: { str: 2, end: 3, agi: 4, mana: 2, luck: 3 },
    np: 4,
    th: "ผู้ขี่พาหนะ",
    passive: "ขี่พาหนะ",
    passiveDesc: "หนีสำเร็จง่ายขึ้น +5 และสำรวจได้โบนัส",
    hint: "มาพร้อมพาหนะ เคลื่อนที่เร็วผิดมนุษย์",
  },
  Caster: {
    base: { str: 1, end: 2, agi: 2, mana: 5, luck: 3 },
    np: 4,
    th: "ผู้ใช้เวท",
    passive: "สร้างอาณาเขต",
    passiveDesc: "อยู่ฐานแล้วเสริมกำแพงเวทได้ถึง 3 ขั้น / ใช้มานาโจมตีแทนพลัง",
    hint: "ร่ายเวทมนตร์ ยันต์และอักขระลอยรอบตัว",
  },
  Assassin: {
    base: { str: 2, end: 2, agi: 4, mana: 1, luck: 3 },
    np: 3,
    th: "นักฆ่าเงา",
    passive: "ซ่อนตัวตน",
    passiveDesc: "สืบข่าว +5 / ถ้าเจอศัตรูตอนสำรวจ ได้ลอบโจมตีรอบแรก (+3 ตีโดน)",
    hint: "โผล่มาจากเงา แทบไม่รู้สึกถึงตัวตน",
  },
  Berserker: {
    base: { str: 5, end: 4, agi: 2, mana: 1, luck: 1 },
    np: 3,
    th: "ผู้คลั่ง",
    passive: "คลั่ง",
    passiveDesc: "ดาเมจ +3 แต่สื่อสารรู้เรื่องยาก (ข้อความในฉากจะเพี้ยน) และกินมานามาสเตอร์มากขึ้น",
    hint: "คำรามอย่างบ้าคลั่ง พละกำลังมหาศาล",
  },
};

export const STAT_LABEL: Record<StatKey, string> = {
  str: "พลัง",
  end: "ทนทาน",
  agi: "ว่องไว",
  mana: "มานา",
  luck: "โชค",
};

export const RANK = ["E-", "E", "D", "C", "B", "A", "A+"];
export function rank(n: number): string {
  return RANK[Math.max(0, Math.min(RANK.length - 1, n + 1))];
}

export const NP_TYPES: Record<NPType, { th: string; desc: string }> = {
  strike: { th: "โจมตีเดี่ยว", desc: "ดาเมจสูงใส่เป้าหมายเดียว (3d10 + อันดับไม้ตาย×3)" },
  barrage: { th: "โจมตีวงกว้าง", desc: "ดาเมจใส่ทุกเซอร์แวนท์ฝ่ายตรงข้ามในฉาก (2d8 + อันดับ×2)" },
  aegis: { th: "ป้อมปราการ", desc: "ทั้งทีมไม่โดนดาเมจรอบนี้ และสะท้อนดาเมจ 1d10" },
  renewal: { th: "ฟื้นคืน", desc: "ฟื้น HP เซอร์แวนท์ 40% และมานา +6" },
};

export const BONUS_POINTS = 3;
export const NP_COST = 8;
export const MAX_STAT = 5;

export interface LocationInfo {
  id: string;
  name: string;
  desc: string;
  icon: string;
}

export const LOCATIONS: LocationInfo[] = [
  { id: "yaowarat", name: "เยาวราช", desc: "ไฟนีออนกับควันจากร้านริมทาง ผู้คนพลุกพล่านแม้ยามดึก", icon: "🏮" },
  { id: "rattanakosin", name: "เกาะรัตนโกสินทร์", desc: "วัดเก่าแก่และกำแพงเมือง แหล่งพลังเวทที่สะสมมาหลายร้อยปี", icon: "🛕" },
  { id: "chaophraya", name: "ริมเจ้าพระยา", desc: "ท่าเรือและสายน้ำที่ไหลผ่านกลางเมือง มีตำนานใต้น้ำมากมาย", icon: "🌊" },
  { id: "siam", name: "สยาม", desc: "ห้างและรถไฟฟ้า ใจกลางเมืองยุคใหม่ที่ไม่เคยหลับ", icon: "🏙️" },
  { id: "sukhumvit", name: "สุขุมวิท", desc: "ตึกสูงกับซอยลึกลับ ด้านมืดของเมืองใหญ่", icon: "🌃" },
  { id: "lumphini", name: "สวนลุมพินี", desc: "สวนกว้างใจกลางเมือง ยามค่ำมืดเงียบงันผิดปกติ", icon: "🌳" },
  { id: "banglamphu", name: "บางลำพู", desc: "ตรอกซอกซอยเก่า ร้านรวงและนักเดินทางจากทั่วโลก", icon: "🎒" },
  { id: "thonburi", name: "ฝั่งธนบุรี", desc: "คลองเก่า บ้านไม้ และวัดร้างที่ไม่ค่อยมีใครกล้าเข้าไป", icon: "🛶" },
];

export function locName(id: string): string {
  return LOCATIONS.find((l) => l.id === id)?.name ?? id;
}

// ---- Bot character pools (original characterisations inspired by Thai history & folklore) ----

export interface BotServantTemplate {
  trueName: string;
  alias: string;
  appearance: string;
  legend: string;
  weakness: string;
  personality: string;
  npName: string;
  npDesc: string;
  npType: NPType;
  classes: ServantClass[];
}

export const BOT_SERVANTS: BotServantTemplate[] = [
  {
    trueName: "สมเด็จพระนเรศวร",
    alias: "นักรบในชุดเกราะทอง",
    appearance: "ชายหนุ่มสวมเกราะโบราณสีทอง ดวงตาแน่วแน่ดุจเหล็กกล้า",
    legend: "วีรกษัตริย์ผู้กอบกู้เอกราช ชนช้างชนะในยุทธหัตถี",
    weakness: "ไม่ยอมถอยแม้เสียเปรียบ",
    personality: "สง่างาม เด็ดขาด ให้เกียรติคู่ต่อสู้",
    npName: "ยุทธหัตถี — ชัยชนะเหนือคอช้าง",
    npDesc: "เรียกช้างศึกพุ่งเข้าชนศัตรูด้วยแรงศรัทธาของแผ่นดิน",
    npType: "strike",
    classes: ["Saber", "Rider"],
  },
  {
    trueName: "ขุนแผน",
    alias: "ชายหนุ่มผู้มีเสน่ห์ต้องมนตร์",
    appearance: "ชายรูปงามในชุดไทยโบราณ มีดาบสะพายหลังและเครื่องรางเต็มตัว",
    legend: "ยอดขุนพลผู้เชี่ยวชาญไสยเวท เจ้าของดาบฟ้าฟื้นและกุมารทอง",
    weakness: "อ่อนไหวต่อเรื่องรัก ใจอ่อนกับสตรี",
    personality: "เจ้าเสน่ห์ ขี้เล่น แต่เฉียบคมยามสู้",
    npName: "ดาบฟ้าฟื้น — สายฟ้าแห่งพันธนาการ",
    npDesc: "ดาบที่หลอมจากเหล็กศักดิ์สิทธิ์ ฟาดฟันพร้อมสายฟ้า",
    npType: "strike",
    classes: ["Saber", "Caster"],
  },
  {
    trueName: "แม่นาก พระโขนง",
    alias: "หญิงสาวผมยาวในชุดไทยโบราณ",
    appearance: "หญิงสาวผมยาวสลวย ใบหน้าซีดขาว อุ้มห่อผ้าไว้แนบอก",
    legend: "ภรรยาผู้รักสามีจนแม้ความตายก็พรากไม่ได้ ผีที่ทั้งน่ากลัวและน่าสงสาร",
    weakness: "กลัวกระดูกหน้าผากของตนถูกเจาะ / ความรักที่ถูกทรยศ",
    personality: "อ่อนหวานแต่ดุร้ายเมื่อถูกคุกคามสิ่งที่รัก",
    npName: "รักนิรันดร์แห่งพระโขนง",
    npDesc: "แขนที่ยืดยาวไร้ขอบเขตคว้าศัตรูทุกตนในเขตแดน",
    npType: "barrage",
    classes: ["Assassin", "Berserker", "Caster"],
  },
  {
    trueName: "พันท้ายนรสิงห์",
    alias: "นายท้ายเรือผู้เคร่งขรึม",
    appearance: "ชายวัยกลางคนกำยำ มีรอยแผลที่คอ ถือพายเหมือนอาวุธ",
    legend: "นายท้ายเรือผู้ซื่อสัตย์ ยอมรับโทษประหารเพื่อรักษากฎมณเฑียรบาล",
    weakness: "ซื่อตรงต่อกฎจนไม่ยอมทำผิดคำสั่งแม้จะเสียเปรียบ",
    personality: "สุขุม ซื่อสัตย์ พูดน้อย",
    npName: "ศาลแห่งความภักดี",
    npDesc: "สละตนเป็นกำแพงปกป้องนายทั้งปวง",
    npType: "aegis",
    classes: ["Lancer", "Rider", "Saber"],
  },
  {
    trueName: "สุนทรภู่",
    alias: "กวีขี้เมาถือพู่กัน",
    appearance: "ชายวัยกลางคนผมยุ่ง ถือพู่กันกับขวดสุรา กลอนลอยวนเป็นตัวอักษรเรืองแสง",
    legend: "กวีเอกผู้ประพันธ์พระอภัยมณี เรื่องราวแห่งปี่วิเศษและนางผีเสื้อสมุทร",
    weakness: "เสียสมาธิง่ายเมื่อเมา / ขี้น้อยใจ",
    personality: "ช่างพูด อารมณ์ศิลปิน เหน็บแนมเก่ง",
    npName: "เพลงปี่พระอภัย — ทุกสิ่งจงหลับใหล",
    npDesc: "เสียงปี่จากบทกลอนทำให้ศัตรูทั้งสนามอ่อนแรง",
    npType: "barrage",
    classes: ["Caster"],
  },
  {
    trueName: "ศรีปราชญ์",
    alias: "เด็กหนุ่มปากกล้า",
    appearance: "ชายหนุ่มร่างบาง ดวงตาเฉลียวฉลาด ถือใบลานเปื้อนเลือด",
    legend: "กวีอัจฉริยะผู้ถูกประหารด้วยปากของตนเอง ก่อนตายสาปให้ดาบที่ฆ่าตนกลับไปฆ่าผู้ประหาร",
    weakness: "ปากไวเกินไป ยั่วยุศัตรูจนพลาดเอง",
    personality: "ฉลาด ปากจัด ภาคภูมิในตนเอง",
    npName: "ธรณีนี่นี้เป็นพยาน",
    npDesc: "คำสาปย้อนกลับที่สะท้อนบาดแผลคืนสู่ผู้ทำร้าย",
    npType: "aegis",
    classes: ["Caster", "Assassin"],
  },
  {
    trueName: "นายขนมต้ม",
    alias: "นักมวยหมัดหนัก",
    appearance: "ชายหนุ่มคาดเชือกที่มือ ร่างเต็มไปด้วยกล้ามเนื้อและรอยแผล",
    legend: "นักมวยไทยเชลยศึกผู้ชนะนักมวยพม่าสิบคนติดต่อกันจนได้อิสรภาพ",
    weakness: "ไม่ใช้อาวุธ จึงเสียเปรียบระยะไกล",
    personality: "ร่าเริง ใจนักสู้ ชอบท้าดวล",
    npName: "สิบชัยแห่งอิสรภาพ",
    npDesc: "ชุดหมัดเข่าศอกต่อเนื่องสิบจังหวะ",
    npType: "strike",
    classes: ["Berserker", "Lancer"],
  },
  {
    trueName: "ท้าวสุรนารี",
    alias: "หญิงแกร่งถือดาบ",
    appearance: "หญิงวัยกลางคนผมเกล้ามวย ถือดาบ แววตาแน่วแน่",
    legend: "วีรสตรีผู้นำชาวเมืองลุกขึ้นสู้จนพ้นภัย",
    weakness: "ห่วงคนรอบข้างจนลืมป้องกันตนเอง",
    personality: "เข้มแข็ง เป็นผู้นำ ห่วงใยผู้อื่น",
    npName: "ทุ่งสัมฤทธิ์ — กองทัพของประชาชน",
    npDesc: "เรียกวิญญาณชาวเมืองผู้กล้าออกมาร่วมรบ",
    npType: "barrage",
    classes: ["Lancer", "Saber", "Rider"],
  },
  {
    trueName: "พระยาพิชัยดาบหัก",
    alias: "นักดาบคู่ดาบหัก",
    appearance: "ชายกำยำถือดาบสองเล่ม เล่มหนึ่งหักครึ่ง",
    legend: "ขุนศึกผู้สู้จนดาบหักคามือแต่ไม่ยอมถอย",
    weakness: "บาดแผลที่มือเก่า",
    personality: "ห้าวหาญ จริงจัง ภักดี",
    npName: "สองดาบไม่สิ้นใจ",
    npDesc: "แม้อาวุธจะหัก วิญญาณนักรบยังลุกโชน",
    npType: "renewal",
    classes: ["Saber", "Berserker", "Lancer"],
  },
  {
    trueName: "พระอภัยมณี",
    alias: "ชายหนุ่มเป่าปี่",
    appearance: "ชายหนุ่มรูปงามถือปี่ทองคำ ท่าทางอ่อนโยน",
    legend: "เจ้าชายผู้เรียนวิชาเป่าปี่แทนวิชาดาบ เสียงปี่ทำให้ผู้ฟังหลับใหลหรือตายได้",
    weakness: "ไม่ชอบความรุนแรง ลังเลก่อนลงมือ",
    personality: "อ่อนโยน ชอบเจรจา",
    npName: "ปี่แก้วสะกดภพ",
    npDesc: "เสียงปี่ที่ทำให้ศัตรูหลับไหล ส่วนพวกพ้องฟื้นพลัง",
    npType: "renewal",
    classes: ["Caster", "Archer"],
  },
  {
    trueName: "นางพญาผีเสื้อสมุทร",
    alias: "หญิงงามจากท้องทะเล",
    appearance: "หญิงงามผิวขาวซีด ผมเปียกน้ำทะเลตลอดเวลา ยามโกรธร่างจะใหญ่โตน่ากลัว",
    legend: "ยักษินีแห่งท้องทะเลผู้หลงรักมนุษย์ ถูกทอดทิ้งจนคลุ้มคลั่ง",
    weakness: "เสียงปี่ / ความรักที่ไม่สมหวัง",
    personality: "หึงหวง รุนแรง แต่ลึก ๆ โดดเดี่ยว",
    npName: "คลื่นแค้นแห่งสมุทร",
    npDesc: "คลื่นยักษ์กลืนกินทุกสิ่งในสนาม",
    npType: "barrage",
    classes: ["Berserker", "Rider"],
  },
  {
    trueName: "เจ้าเงาะ (พระสังข์)",
    alias: "เด็กหนุ่มหน้าตาประหลาด",
    appearance: "สวมรูปเงาะผิวดำหยิกหยอง แต่บางครั้งเผยแสงทองเรืองรองจากข้างใน",
    legend: "เจ้าชายที่ซ่อนตัวในรูปเงาะ ตีคลีชนะเทวดา",
    weakness: "หากถูกบังคับให้ถอดรูปเงาะต่อหน้าผู้คน จะเสียสมาธิ",
    personality: "ขี้เล่น ซุกซน แต่สูงศักดิ์",
    npName: "รูปทองใต้คราบเงาะ",
    npDesc: "ถอดรูปเงาะ เผยกายทองคำที่ไร้รอยแผล",
    npType: "renewal",
    classes: ["Assassin", "Archer", "Rider"],
  },
  {
    trueName: "พระราม (นารายณ์อวตาร)",
    alias: "นักธนูผิวเขียว",
    appearance: "ชายหนุ่มผิวสีเขียวเข้ม ถือคันศรขนาดใหญ่",
    legend: "เทพอวตารผู้ยิงศรพรหมาสตร์ปราบทศกัณฐ์",
    weakness: "ยึดมั่นในธรรมจนถูกหลอกได้ง่าย",
    personality: "สงบ สูงส่ง ยุติธรรม",
    npName: "ศรพรหมาสตร์",
    npDesc: "ศรศักดิ์สิทธิ์ที่แยกออกเป็นศรนับพันพุ่งหาเป้าหมาย",
    npType: "strike",
    classes: ["Archer"],
  },
  {
    trueName: "หนุมาน",
    alias: "วานรขาวหาวเป็นดาวเป็นเดือน",
    appearance: "วานรขนขาวสวมเครื่องทรง มีกุณฑลและขนเพชร",
    legend: "ทหารเอกผู้ไม่มีวันตายตราบที่ลมพัดผ่าน",
    weakness: "เจ้าชู้ / หลงกลเพราะความมั่นใจ",
    personality: "ซุกซน มั่นใจ ภักดีต่อนาย",
    npName: "อมพลับพลา — เมืองในปาก",
    npDesc: "ร่างใหญ่โตจนปกคลุมสนามรบ ปกป้องพวกพ้องไว้ในปาก",
    npType: "aegis",
    classes: ["Berserker", "Lancer", "Rider", "Assassin"],
  },
];

export const BOT_MASTER_NAMES = [
  "ภูริ วงศ์เวทย์",
  "ชลธิชา ศรีมนตรา",
  "กันตพงศ์ เทพอาคม",
  "ณิชา สุริยะไสย",
  "อาจารย์ทองดี",
  "หลิน เจิ้งเหวย",
  "พิมพ์ลดา จันทราคม",
  "เอ็ดเวิร์ด แอชครอฟต์",
  "ธีร์ อัครเวทิน",
  "ยายเพียร",
];

export const BOT_MAGECRAFT = [
  "ไสยศาสตร์สายเขมร ลงอักขระยันต์",
  "เวทธาตุน้ำจากสายเจ้าพระยา",
  "หุ่นเชิดและกุมารทอง",
  "เวทมนตร์ตะวันตกสายอัญมณี",
  "หมอผีสายป่า เรียกสัตว์อสูร",
  "นักวิชาการเวท ใช้คอมพิวเตอร์ร่วมกับยันต์",
];

export const BOT_WISHES = [
  "อยากให้ตระกูลกลับมายิ่งใหญ่",
  "อยากชุบชีวิตคนที่รัก",
  "อยากรู้ความจริงของจอกศักดิ์สิทธิ์",
  "แค่อยากรอดชีวิต ถูกบังคับให้เข้าร่วม",
  "อยากได้พลังที่ไม่มีใครเทียบ",
  "อยากปกป้องเมืองนี้จากสงคราม",
];

export const BOT_PERSONAS = [
  "ระแวง: ชอบอยู่ฐานและสืบข่าว บุกเมื่อมั่นใจ",
  "บ้าสู้: ชอบออกสำรวจและบุก",
  "นักเจรจา: ชอบคุยก่อนสู้ หนีเมื่อเสียเปรียบ",
  "นักล่า: ตามล่าทีมที่รู้ที่อยู่",
];
