import borders from "@/data/ossetia-borders.json";
import { placeKey } from "@/lib/villages";
import type { MapFocus } from "@/lib/map-geo";

type Place = {
  name: string;
  latitude: number;
  longitude: number;
  /** Одноимённые селения в разных ущельях: точка подходит, только если регион фамилии содержит одно из слов. */
  regions?: string[];
  /** «Верхний X» поставлен в точку X: самого селения в OSM нет. */
  approx?: boolean;
  /**
   * Название без «Верхний/Нижний», а на месте два селения: какое из них, источник не говорит.
   * Точка стоит посередине между ними и подписана «Верхний или Нижний, по источнику не ясно».
   */
  ambiguous?: boolean;
  /** Подпись такой точки, если сёла не «Верхний и Нижний» («Верхний Мизур или нынешний посёлок, …»). */
  ambiguousNote?: string;
  /** Сёла, между которыми стоит такая точка: памятники селения берутся у них, а не у условной середины. */
  candidates?: string[];
  /** Другое название того же селения по источнику: точка — у селения с этим названием. */
  sameAs?: string;
};

// Settlement centers used to place pins. Names match catalog spellings.
const places: Place[] = [
  { name: "Моздок", latitude: 43.7436, longitude: 44.6519 },
  { name: "Дигора", latitude: 43.16, longitude: 44.15847 },
  { name: "Ногир", latitude: 43.078, longitude: 44.633 },
  { name: "Михайловское", latitude: 43.098, longitude: 44.612 },
  { name: "Октябрьское", latitude: 43.062, longitude: 44.742 },
  { name: "Фиагдон", latitude: 42.833, longitude: 44.306 },
  { name: "Кармадон", latitude: 42.835, longitude: 44.487 },
  { name: "Бурон", latitude: 42.793, longitude: 43.938 },
  { name: "Цхинвал", latitude: 42.2257, longitude: 43.9701 },
  { name: "Цхинвали", latitude: 42.2257, longitude: 43.9701 },
  { name: "Дзау", latitude: 42.399, longitude: 43.924 },
  { name: "Квайса", latitude: 42.532, longitude: 43.638 },
  // Родовые селения из family_details.home_villages: Nominatim (OSM), только в границах Осетии, проверено вручную.
  { name: "Абана", latitude: 42.60452, longitude: 44.38887, regions: ["тырсыгом", "трусов"] }, // აბანო — place/isolated_dwelling, ирон.: Абана (Казбегский муниципалитет, Мцхета-Мтианети)
  { name: "Алагир", latitude: 43.03984, longitude: 44.22045 }, // place/town, ирон.: Алагир (Алагирское городское поселение, Алагирский район)
  { name: "Ардон", latitude: 43.17581, longitude: 44.30555 }, // place/town, ирон.: Æрыдон (Ардонское городское поселение, Ардонский район)
  { name: "Архон", latitude: 42.82659, longitude: 44.11684 }, // place/hamlet, ирон.: Æрхон (Мизурское сельское поселение, Алагирский район)
  { name: "Ахсау", latitude: 42.95498, longitude: 43.72266 }, // place/hamlet, ирон.: Æхсæу (Гуларское сельское поселение, Ирафский район)
  { name: "Бад", latitude: 42.82168, longitude: 44.05113 }, // place/hamlet, ирон.: Бад (Мизурское сельское поселение, Алагирский район)
  { name: "Барзикау", latitude: 42.84176, longitude: 44.31044 }, // place/hamlet, ирон.: Барзыхъæу (Фиагдонское сельское поселение, Алагирский район)
  { name: "Батако", latitude: 43.37956, longitude: 44.53803 }, // place/village, ирон.: Батæхъо (Батакоевское сельское поселение, Правобережный район)
  { name: "Беслан", latitude: 43.1918, longitude: 44.54396 }, // place/town, ирон.: Беслæн (Бесланское городское поселение, Правобережный район)
  { name: "Брут", latitude: 43.2674, longitude: 44.44406 }, // place/village, ирон.: Брут (Брутское сельское поселение, Правобережный район)
  { name: "Верхний Згид", latitude: 42.86958, longitude: 43.95969 }, // place/hamlet, ирон.: Уæллаг Зджыд (Мизурское сельское поселение, Алагирский район)
  { name: "Верхний Кусджыта", latitude: 42.46721, longitude: 44.05362, approx: true }, // приблизительно: Кусджыта
  { name: "Верхний Мизур", latitude: 42.865794, longitude: 44.080831 }, // «Потерянная Осетия», объект 116 (покинутое село); Цагаева, ч. 2, с. 187: Уæллаг Мызур
  { name: "Верхний Суадаг", latitude: 43.04585, longitude: 44.27812, approx: true }, // приблизительно: Суадаг
  { name: "Верхний Фаснал", latitude: 42.93642, longitude: 43.81831, approx: true }, // приблизительно: Фаснал
  { name: "Верхняя Саниба", latitude: 43.01025, longitude: 44.55984 }, // place/village, ирон.: Уæллаг Саниба (Верхнесанибанское сельское поселение, Пригородный район)
  { name: "Владикавказ", latitude: 43.02459, longitude: 44.68211 }, // place/city, ирон.: Дзæуджыхъæу (городской округ Владикавказ, Северная Осетия — Алания)
  { name: "Галиат", latitude: 42.92157, longitude: 43.84777 }, // place/hamlet (Галиатское сельское поселение, Ирафский район)
  { name: "Гизель", latitude: 43.04353, longitude: 44.56781 }, // place/village, ирон.: Джызæл (Гизельское сельское поселение, Пригородный район)
  { name: "Горный Карца", latitude: 42.92301, longitude: 44.2924 }, // Карца — place/hamlet (Алагирский район, Северная Осетия — Алания)
  { name: "Гули", latitude: 42.85991, longitude: 44.3025 }, // Гули — place/hamlet (Фиагдонское сельское поселение, Алагирский район)
  { name: "Гуркумта", latitude: 42.68118, longitude: 44.05211 }, // place/locality, ирон.: Гуыркъуымтæ (Елгона, Нарское сельское поселение)
  { name: "Гусара", latitude: 42.9305, longitude: 44.36367 }, // Гусыра — place/hamlet, ирон.: Гуысыра (Алагирский район, Северная Осетия — Алания)
  { name: "Гыццыл Гуфта", latitude: 42.34598, longitude: 43.91027 }, // place/hamlet, ирон.: Гыццыл Гуфта (Кодибин, Дзауский район)
  { name: "Дагом", latitude: 42.86132, longitude: 44.18578, regions: ["алагир"] }, // Дагом — place/hamlet, ирон.: Дагом (Унальское сельское поселение, Алагирский район)
  { name: "Даллагкау", latitude: 42.85048, longitude: 44.31035 }, // place/hamlet, ирон.: Дæллагхъæу (Фиагдонское сельское поселение, Алагирский район)
  { name: "Дарг-Кох", latitude: 43.26741, longitude: 44.35987 }, // place/village, ирон.: Хъахъхъæдур (Дарг-Кохское сельское поселение, Кировский район)
  { name: "Даргавс", latitude: 42.83688, longitude: 44.43866 }, // place/village, ирон.: Дæргъæвс (Даргавское сельское поселение, Пригородный район)
  { name: "Джимара", latitude: 42.6393, longitude: 44.33268, regions: ["трусов"] }, // ჯიმარა — place/hamlet, ирон.: Джимара (Казбегский муниципалитет, Мцхета-Мтианети)
  { name: "Джими", latitude: 42.83094, longitude: 44.1777 }, // place/locality (Алагирский район, Северная Осетия — Алания)
  { name: "Дзивгис", latitude: 42.87717, longitude: 44.31371 }, // place/hamlet, ирон.: Дзывгъис (Фиагдонское сельское поселение, Алагирский район)
  { name: "Дзимыр", latitude: 42.1561, longitude: 44.32435 }, // Ног Дзимыр — place/hamlet, ирон.: Ног Дзимыр (Цолд, Ленингор)
  { name: "Дзинага", latitude: 42.89864, longitude: 43.70397 }, // place/village, ирон.: Дзынагъа (Гуларское сельское поселение, Ирафский район)
  { name: "Дзомаг", latitude: 42.56606, longitude: 44.04581 }, // Уæллаг Дзомагъ — place/locality, ирон.: Уæллаг Дзомагъ (Дзауский район, Южная Осетия)
  { name: "Дзуарикау", latitude: 43.02206, longitude: 44.4094, regions: ["дзуарикауск"] }, // Дзуарикау — place/village, ирон.: Дзуарыхъæу (Дзуарикауское сельское поселение, Алагирский район); lostosetia.ru/object/324 в 0,43 км
  { name: "Дзуарикау", latitude: 42.84474, longitude: 44.33056, regions: ["куртатин"] }, // Дзуарикау — place/hamlet (Фиагдонское сельское поселение, Алагирский район)
  { name: "Донисар", latitude: 42.86224, longitude: 44.19868 }, // place/locality, ирон.: Донысæр (Унальское сельское поселение, Алагирский район)
  { name: "Донифарс", latitude: 43.00097, longitude: 43.76511 }, // place/hamlet (Задалеское сельское поселение, Ирафский район)
  { name: "Дунта", latitude: 42.90147, longitude: 43.84973, regions: ["дигор", "уаллагком"] }, // Дунта — place/hamlet, ирон.: Дымтæ (Галиатское сельское поселение, Ирафский район)
  { name: "Дур-Дур", latitude: 43.12613, longitude: 44.02972 }, // place/village, ирон.: Дур-Дур (Дур-Дурское сельское поселение, Дигорский район)
  { name: "Задалеск", latitude: 43.01077, longitude: 43.7995 }, // Нижний Задалеск — place/hamlet, ирон.: Дæллаг Задæлеск (Задалеское сельское поселение, Ирафский район)
  { name: "Заманкул", latitude: 43.34679, longitude: 44.40363 }, // place/village, ирон.: Заманхъул (Заманкульское сельское поселение, Правобережный район)
  { name: "Зарамаг", latitude: 42.69408, longitude: 43.96804 }, // Нижний Зарамаг — place/hamlet, Зарамагское с. п.
  { name: "Згид", latitude: 42.86958, longitude: 43.95969 }, // Верхний Згид — place/hamlet, ирон.: Уæллаг Зджыд (Мизурское сельское поселение, Алагирский район)
  { name: "Згил", latitude: 42.65739, longitude: 43.82715 }, // place/hamlet, ирон.: Згъил (Зарамагское сельское поселение, Алагирский район)
  { name: "Зильги", latitude: 43.23325, longitude: 44.52482 }, // Зильга — place/village, ирон.: Зилгæ (Зильгинское сельское поселение, Правобережный район)
  { name: "Кадат", latitude: 42.83939, longitude: 44.27712 }, // place/locality (Фиагдонское сельское поселение, Алагирский район)
  { name: "Кадгарон", latitude: 43.12991, longitude: 44.33067 }, // place/village, ирон.: Хъæдгæрон (Кадгаронское сельское поселение, Ардонский район)
  { name: "Какадур", latitude: 42.83029, longitude: 44.39827 }, // place/hamlet, ирон.: Хъахъхъæдур (Даргавское сельское поселение, Пригородный район)
  { name: "Калак", latitude: 42.66176, longitude: 43.83153 }, // place/hamlet, ирон.: Калак (Зарамагское сельское поселение, Алагирский район)
  { name: "Камата", latitude: 42.95422, longitude: 43.79019 }, // place/hamlet, ирон.: Къаматæ (Махческое сельское поселение, Ирафский район)
  { name: "Камунта", latitude: 42.90901, longitude: 43.85251 }, // place/hamlet, ирон.: Къæмынтæ (Галиатское сельское поселение, Ирафский район)
  { name: "Кани", latitude: 42.84485, longitude: 44.50971 }, // place/village, ирон.: Хъæни (Кармадонское сельское поселение, Пригородный район)
  { name: "Каратикау", latitude: 42.62415, longitude: 44.34987 }, // კართსოფელი — place/hamlet, ирон.: Хъаратыхъæу (Казбегский муниципалитет, Мцхета-Мтианети)
  { name: "Карца", latitude: 42.92301, longitude: 44.2924, regions: ["куртатин"] }, // Карца — place/hamlet (Алагирский район, Северная Осетия — Алания)
  { name: "Кахтисар", latitude: 42.87973, longitude: 44.45153 }, // place/hamlet, ирон.: Къæхтысæр (Пригородный район, Северная Осетия — Алания)
  { name: "Кесатикау", latitude: 42.64419, longitude: 44.11781 }, // place/hamlet, ирон.: Козатыхъæу (Нарское сельское поселение, Алагирский район)
  { name: "Кобан", latitude: 42.9147, longitude: 44.47819 }, // place/village, ирон.: Хъобан (Кобанское сельское поселение, Пригородный район)
  { name: "Кола", latitude: 42.47301, longitude: 43.9076 }, // Хъола — place/isolated_dwelling, ирон.: Хъола (Дзауский район, Южная Осетия)
  { name: "Кора", latitude: 42.82489, longitude: 44.22937, regions: ["куртатин"] }, // Кора — place/locality (Алагирский район, Северная Осетия — Алания)
  { name: "Кора-Урсдон", latitude: 43.08536, longitude: 44.06949 }, // place/village, ирон.: Урсдон (Кора-Урсдонское сельское поселение, Дигорский район)
  { name: "Кусджыта", latitude: 42.46721, longitude: 44.05362 }, // Къусджытæ — place/hamlet, ирон.: Къусджытæ (Дзауский район, Южная Осетия)
  { name: "Ламардон", latitude: 42.83837, longitude: 44.41132 }, // place/hamlet, ирон.: Ламардон (Даргавское сельское поселение, Пригородный район)
  { name: "Лац", latitude: 42.82539, longitude: 44.29568 }, // place/hamlet (Фиагдонское сельское поселение, Алагирский район)
  { name: "Лезгор", latitude: 43.01509, longitude: 43.77003 }, // place/hamlet (Задалеское сельское поселение, Ирафский район)
  { name: "Лесор", latitude: 42.53401, longitude: 43.67937 }, // place/village, ирон.: Лесор (Дзауский район, Южная Осетия)
  { name: "Лисри", latitude: 42.66927, longitude: 43.8577 }, // place/hamlet, ирон.: Лисри (Зарамагское сельское поселение, Алагирский район)
  { name: "Луар", latitude: 42.8496, longitude: 44.13311 }, // place/locality (Унальское сельское поселение, Алагирский район)
  { name: "Малая Гуфта", latitude: 42.34598, longitude: 43.91027 }, // Гыццыл Гуфта — place/hamlet, ирон.: Гыццыл Гуфта (Кодибин, Дзауский район)
  { name: "Махческ", latitude: 42.96239, longitude: 43.7864 }, // place/village, ирон.: Мæхческ (Махческое сельское поселение, Ирафский район)
  // «Мизур» без уточнения: Верхний Мизур или посёлок (Мызуры бын, основан в конце XIX в.), по источнику не ясно.
  // Середина между посёлком (42.85068, 44.05513) и Верхним Мизуром (42.865794, 44.080831).
  {
    name: "Мизур",
    latitude: 42.858237,
    longitude: 44.067981,
    ambiguous: true,
    ambiguousNote: "Верхний Мизур или нынешний посёлок, по источнику не ясно",
    candidates: ["Верхний Мизур", "Нижний Мизур"],
  },
  { name: "Нижний Мизур", latitude: 42.85068, longitude: 44.05513 }, // посёлок Мизур (OSM place/village, ирон. Мызур); Цагаева, ч. 2, с. 187: Мызуры бын «под Мизуром»
  { name: "Моска", latitude: 42.91523, longitude: 43.68206 }, // place/hamlet, ирон.: Москъа (Стур-Дигорское сельское поселение, Ирафский район)
  { name: "Мсхлеби", latitude: 42.37965, longitude: 43.91131 }, // Хслеб — place/village, ирон.: Хслеб (Дзауский район, Южная Осетия)
  { name: "Назиджин", latitude: 42.83094, longitude: 44.01487 }, // place/locality (Мизурское сельское поселение, Алагирский район)
  { name: "Нар", latitude: 42.67988, longitude: 44.02137 }, // place/village, ирон.: Нар (Нарское сельское поселение, Алагирский район)
  { name: "Нижний Кани", latitude: 42.85111, longitude: 44.51627 }, // place/hamlet (Кармадонское сельское поселение, Пригородный район)
  { name: "Нижний Нар", latitude: 42.98533, longitude: 43.78389 }, // place/hamlet (Задалеское сельское поселение, Ирафский район)
  { name: "Ольгинское", latitude: 43.15702, longitude: 44.68913 }, // place/village, ирон.: Уæтæртæ (Ольгинское сельское поселение, Правобережный район)
  { name: "Ортеви", latitude: 42.29627, longitude: 44.04167 }, // Ортъеу — place/village, ирон.: Ортъеу (Цхинвальский район, Южная Осетия)
  { name: "Регах", latitude: 42.66354, longitude: 44.03789 }, // place/locality (Нарское сельское поселение, Алагирский район)
  { name: "Саниба", latitude: 42.8363, longitude: 44.52856 }, // Старая Саниба — place/village, Кармадонское с. п.
  { name: "Сатат", latitude: 42.68648, longitude: 43.94639 }, // place/hamlet, ирон.: Сатъат (Зарамагское сельское поселение, Алагирский район)
  { name: "Синдзикау", latitude: 43.10858, longitude: 44.10679 }, // Карман-Синдзикау — place/village, ирон.: Хъарман-Сындзыхъæу (Карман-Синдзикауское сельское поселение, Дигорский район)
  { name: "Стур-Дигора", latitude: 42.90303, longitude: 43.6536 }, // place/village, ирон.: Стыр Дыгур (Стур-Дигорское сельское поселение, Ирафский район)
  // «Потерянная Осетия», объект 116: Верхний Мизур прежде называли Мизур, «или Стыр Мызур, что обозначает Большой Мизур».
  { name: "Стыр Мизур", latitude: 42.865794, longitude: 44.080831, sameAs: "Верхний Мизур" },
  { name: "Суадаг", latitude: 43.04585, longitude: 44.27812 }, // place/village, ирон.: Суадаг (Суадагское сельское поселение, Алагирский район)
  { name: "Суатиси", latitude: 42.63064, longitude: 44.38216 }, // სუათისი — place/hamlet, ирон.: Суатъис (Казбегский муниципалитет, Мцхета-Мтианети)
  { name: "Теп", latitude: 42.66075, longitude: 44.31845 }, // ტეფი — place/hamlet, ирон.: Тъеп (Казбегский муниципалитет, Мцхета-Мтианети)
  { name: "Тиб", latitude: 42.67091, longitude: 43.91062 }, // place/hamlet, ирон.: Тиб (Зарамагское сельское поселение, Алагирский район)
  { name: "Тибсли", latitude: 42.68865, longitude: 43.98961 }, // place/isolated_dwelling, ирон.: Тибсыли (Зарамагское сельское поселение, Алагирский район)
  { name: "Тли", latitude: 42.66609, longitude: 43.89311 }, // Тли — place/locality (Зарамагское сельское поселение, Алагирский район)
  { name: "Тменикау", latitude: 42.82898, longitude: 44.494 }, // place/hamlet, ирон.: Тменыхъæу (Кармадонское сельское поселение, Пригородный район)
  // «Унал» без уточнения: источник не говорит, Верхний или Нижний. Точка посередине между ними, с подписью.
  { name: "Унал", latitude: 42.85265, longitude: 44.152, ambiguous: true, candidates: ["Верхний Унал", "Нижний Унал"] }, // середина между Нижним (42.8592, 44.1485) и Верхним (42.8461, 44.1555) Уналом
  { name: "Нижний Унал", latitude: 42.8592, longitude: 44.1485 }, // «Потерянная Осетия», объект 1349
  { name: "Верхний Унал", latitude: 42.8461, longitude: 44.1555 }, // «Потерянная Осетия», объект 1351
  { name: "Урикау", latitude: 42.82947, longitude: 44.28601 }, // place/hamlet, ирон.: Уырыхъæу (Фиагдонское сельское поселение, Алагирский район)
  { name: "Урсдон", latitude: 42.87243, longitude: 44.19647, regions: ["алагир", "урсдон"] }, // Урсдон — place/hamlet, ирон.: Урсдон (Унальское сельское поселение, Алагирский район); lostosetia.ru/object/34 — то же селение Урсдонского ущелья (50 м)
  { name: "Фазикау", latitude: 42.52459, longitude: 43.64319, regions: ["джоджор"] }, // Фæзыхъæу — place/village, ирон.: Фæзыхъæу (Дзауский район, Южная Осетия)
  { name: "Фаснал", latitude: 42.93642, longitude: 43.81831 }, // place/hamlet, ирон.: Фæснæл (Махческое сельское поселение, Ирафский район)
  { name: "Ханаз", latitude: 42.99768, longitude: 43.80765 }, // place/locality (Задалеское сельское поселение, Ирафский район)
  { name: "Харисджин", latitude: 42.8164, longitude: 44.24964 }, // place/hamlet, ирон.: Хæрисджын (Фиагдонское сельское поселение, Алагирский район)
  { name: "Хидикус", latitude: 42.82307, longitude: 44.27966 }, // place/hamlet, ирон.: Хидыхъус (Фиагдонское сельское поселение, Алагирский район)
  { name: "Хинцаг", latitude: 42.86221, longitude: 44.4514 }, // Цагат Хинцаг — landuse/residential, ирон.: Цæгат Хынцæг (Пригородный район, Северная Осетия — Алания)
  { name: "Холст", latitude: 42.82836, longitude: 44.1497 }, // place/hamlet, ирон.: Холыст (Унальское сельское поселение, Алагирский район)
  { name: "Хонсар", latitude: 42.90504, longitude: 43.84328 }, // historic/ruins (90Н-009, Камунта)
  { name: "Христиановское", latitude: 43.16, longitude: 44.15847 }, // Дигора — place/town (бывшее Христиановское)
  { name: "Хумалаг", latitude: 43.2412, longitude: 44.47214 }, // place/village, ирон.: Хуымæллæг (Хумалагское сельское поселение, Правобережный район)
  { name: "Хумалак", latitude: 43.2412, longitude: 44.47214 }, // = Хумалаг
  { name: "Хуце", latitude: 42.41253, longitude: 43.95717 }, // Хуыцъе — place/village, ирон.: Хуыцъе (Дзауский район, Южная Осетия)
  { name: "Цамад", latitude: 42.86244, longitude: 44.17503, regions: ["алагир"] }, // Цамад — place/hamlet, ирон.: Цъамад (Унальское сельское поселение, Алагирский район)
  { name: "Цамад", latitude: 42.45667, longitude: 43.90258, regions: ["южная осетия"] }, // Цъамад — place/isolated_dwelling, ирон.: Цъамад (Дзауский район, Южная Осетия)
  { name: "Цей", latitude: 42.80541, longitude: 43.94746 }, // Нижний Цей — place/hamlet, Цейское с. п.
  { name: "Цимити", latitude: 42.8336, longitude: 44.29248 }, // Цмити — place/hamlet (Фиагдонское сельское поселение, Алагирский район)
  { name: "Цми", latitude: 42.69438, longitude: 43.98204, regions: ["нарск", "туал"] }, // Цми — place/hamlet, ирон.: Цыми (Зарамагское сельское поселение, Алагирский район)
  { name: "Цмити", latitude: 42.8336, longitude: 44.29248, regions: ["куртатин"] }, // Цмити — place/hamlet (Фиагдонское сельское поселение, Алагирский район)
  { name: "Чесельт", latitude: 42.47587, longitude: 43.92548 }, // Чеселт — place/hamlet, ирон.: Чеселт (Дзауский район, Южная Осетия)
  { name: "Чикола", latitude: 43.19814, longitude: 43.9233 }, // place/village, ирон.: Цыкола (Чиколинское сельское поселение, Ирафский район)
  { name: "Чми", latitude: 42.85161, longitude: 44.63785 }, // place/village, ирон.: Цыми (Затеречный район, городской округ Владикавказ)
  { name: "Эльхот", latitude: 43.34418, longitude: 44.20113 }, // Эльхотово — place/village, ирон.: Елхот (Эльхотовское сельское поселение, Кировский район)
  // С lostosetia.ru («Потерянная Осетия»): в OSM этих селений нет, ущелье на сайте совпадает с регионом фамилии.
  {
    name: "Абайтикау",
    latitude: 42.664363,
    longitude: 44.174591,
    regions: ["закин", "зака", "заккадон"],
  }, // lostosetia.ru/object/61 — сторожевая башня Абаевых в Абайтикау, Заккадонское (Закинское) ущелье
  { name: "Андиатыкау", latitude: 42.744581, longitude: 44.233831, regions: ["куртатин", "хилак"] }, // lostosetia.ru/object/93 — Андиатикау, Фиагдонское ущелье, Куртатинское общество
  { name: "Джизи", latitude: 42.90235, longitude: 44.40659, regions: ["куртатин"] }, // lostosetia.ru/object/65 — Куртатинское общество
  { name: "Суларта", latitude: 42.880192, longitude: 44.043984, regions: ["алагир"] }, // lostosetia.ru/object/120 — Ардонское ущелье, Алагирское общество
  { name: "Тоборза", latitude: 42.69798, longitude: 44.003261, regions: ["туал", "нарск"] }, // lostosetia.ru/object/364 — Нарское ущелье, Туальское общество
  // По «Связи с фамилиями» lostosetia.ru для фамилий без родового селения в базе. Регион — ущелье и общество объекта на сайте.
  { name: "Бабиат", latitude: 42.671321, longitude: 44.024137, regions: ["нарск", "туальск"] }, // lostosetia.ru/object/196/ — объект-селение; Нарское ущелье, Туальское общество
  { name: "Бецойта", latitude: 42.811215, longitude: 44.117032, regions: ["архонск", "алагирск"] }, // lostosetia.ru/object/112/ — объект-селение; Архонское ущелье, Алагирское общество
  { name: "Бирагта", latitude: 42.614053, longitude: 43.928944, regions: ["зругск", "туальск"] }, // lostosetia.ru/object/177/ — объект-селение; Зругское ущелье, Туальское общество
  { name: "Гулар", latitude: 42.897398, longitude: 43.717383, regions: ["дигорск"] }, // lostosetia.ru/object/252/ — объект-селение; Дигорское общество
  { name: "Дайкау", latitude: 42.833777, longitude: 44.094781, regions: ["архонск", "алагирск"] }, // lostosetia.ru/object/41/ — объект-селение; Архонское ущелье, Алагирское общество
  {
    name: "Джимара",
    latitude: 42.81557,
    longitude: 44.3806,
    regions: ["геналдонск", "тагаурск", "даргав"],
  }, // place/village, ирон.: Джимара (Даргавское сельское поселение, Пригородный район); на lostosetia.ru/object/17 и /529 — памятники в 0,5 км
  { name: "Джинат", latitude: 42.604042, longitude: 44.002096, regions: ["нар"] }, // lostosetia.ru/object/205 — «Джинат (Гинат)», объект-селение; в OSM рядом ручей Гинат (Нарское с. п.)
  { name: "Дзоцита", latitude: 42.687993, longitude: 43.978078 }, // lostosetia.ru/object/160/ — объект-селение; ущелье на сайте не указано
  {
    name: "Зинцар",
    latitude: 42.885373,
    longitude: 44.166251,
    regions: ["ардонск", "алагирск"],
    approx: true,
  }, // lostosetia.ru/object/1201/ — по памятнику, приблизительно; Ардонское ущелье, Алагирское общество
  { name: "Инджинта", latitude: 42.877271, longitude: 44.178657, regions: ["алагирск"] }, // lostosetia.ru/object/98/ — объект-селение; Алагирское общество
  { name: "Калантаров", latitude: 43.79001, longitude: 44.554496 }, // lostosetia.ru/object/259/ — объект-селение; ущелье на сайте не указано
  { name: "Камсхо", latitude: 42.662126, longitude: 43.841025 }, // lostosetia.ru/object/670/ — объект-селение; ущелье на сайте не указано
  { name: "Кумбулта", latitude: 42.991914, longitude: 43.743929, regions: ["урухск", "дигорск"] }, // lostosetia.ru/object/563/ — объект-селение; Урухское ущелье, Дигорское общество
  { name: "Курайтта", latitude: 42.856441, longitude: 43.978071, regions: ["садонск", "алагирск"] }, // lostosetia.ru/object/121/ — объект-селение; Садонское ущелье, Алагирское общество
  { name: "Лекът", latitude: 42.821704, longitude: 44.123901, regions: ["архонск", "алагирск"] }, // lostosetia.ru/object/747/ — объект-селение; Архонское ущелье, Алагирское общество
  { name: "Мидагкагкау", latitude: 42.8036, longitude: 43.934718, regions: ["цейск", "алагирск"] }, // lostosetia.ru/object/129/ — объект-селение; Цейское ущелье, Алагирское общество
  {
    name: "Нижний Зарамаг",
    latitude: 42.698608,
    longitude: 43.949385,
    regions: ["ардонск", "туальск"],
  }, // lostosetia.ru/object/845/ — объект-селение; Ардонское ущелье, Туальское общество
  { name: "Ногкау", latitude: 42.868867, longitude: 44.04811, regions: ["ардонск", "алагирск"] }, // lostosetia.ru/object/760/ — объект-селение; Ардонское ущелье, Алагирское общество
  { name: "Ногкау", latitude: 42.89514, longitude: 43.693799, regions: ["дигорск"] }, // lostosetia.ru/object/713/ — объект-селение; Дигорское общество
  { name: "Одола", latitude: 42.911413, longitude: 43.670024, regions: ["урухск", "дигорск"] }, // lostosetia.ru/object/847/ — объект-селение; Урухское ущелье, Дигорское общество
  { name: "Пиева хутор", latitude: 43.951667, longitude: 44.645833 }, // lostosetia.ru/object/1179/ — объект-селение; ущелье на сайте не указано
  {
    name: "Сахагката",
    latitude: 42.869898,
    longitude: 44.107611,
    regions: ["ардонск", "алагирск"],
  }, // lostosetia.ru/object/118/ — объект-селение; Ардонское ущелье, Алагирское общество
  { name: "Таугазта", latitude: 42.650874, longitude: 43.993677, regions: ["зругск", "алагирск"] }, // lostosetia.ru/object/174/ — объект-селение; Зругское ущелье, Алагирское общество
  {
    name: "Уакац",
    latitude: 42.947947,
    longitude: 43.803079,
    regions: ["сонгутидонск", "дигорск"],
    approx: true,
  }, // lostosetia.ru/object/587/ — по памятнику, приблизительно; Сонгутидонское ущелье, Дигорское общество
  { name: "Уарце", latitude: 42.67219, longitude: 43.984459 }, // lostosetia.ru/object/163/ — объект-селение; ущелье на сайте не указано
  {
    name: "Фараскатта",
    latitude: 42.970139,
    longitude: 43.794586,
    regions: ["сонгутидонск", "дигорск"],
  }, // lostosetia.ru/object/238/ — объект-селение; Сонгутидонское ущелье, Дигорское общество
  { name: "Хасита", latitude: 42.603221, longitude: 43.930148, regions: ["зругск", "туальск"] }, // lostosetia.ru/object/179/ — объект-селение; Зругское ущелье, Туальское общество
  { name: "Ход", latitude: 42.876061, longitude: 44.010782, regions: ["ардонск", "алагирск"] }, // lostosetia.ru/object/47/ — объект-селение; Ардонское ущелье, Алагирское общество
  { name: "Хутор Большой Осетинский", latitude: 43.947892, longitude: 44.806111 }, // lostosetia.ru/object/1180/ — объект-селение; ущелье на сайте не указано
  {
    name: "Цагат Ламардон",
    latitude: 42.822059,
    longitude: 44.412827,
    // Даргавская котловина в Гизельдонском ущелье: одно село (решение владельца 9.12.2026; «Потерянная Осетия»,
    // объект 67, и переписи 1863 и 1886, т. 1, знают одно Цагат Ламардон).
    regions: ["гизельдонск", "тагаурск", "даргавск"],
  }, // lostosetia.ru/object/67/ — объект-селение; Гизельдонское ущелье, Тагаурское общество
  {
    name: "Царгаста",
    latitude: 42.686431,
    longitude: 43.938534,
    regions: ["мамисонск", "туальск"],
  }, // lostosetia.ru/object/1158/ — объект-селение; Мамисонское ущелье, Туальское общество
  { name: "Цус", latitude: 42.842752, longitude: 44.064175, regions: ["ардонск", "алагирск"] }, // lostosetia.ru/object/133/ — объект-селение; Ардонское ущелье, Алагирское общество
];

const abkhaziaRing =
  borders.features.find((feature) => feature.properties.name === "Абхазия")?.geometry
    .coordinates[0] ?? [];

export function inAbkhazia(latitude: number, longitude: number) {
  let inside = false;
  for (
    let index = 0, previous = abkhaziaRing.length - 1;
    index < abkhaziaRing.length;
    previous = index++
  ) {
    const current = abkhaziaRing[index];
    const before = abkhaziaRing[previous];
    if (!current || !before) continue;
    const xi = current[0];
    const yi = current[1];
    const xj = before[0];
    const yj = before[1];
    if (xi == null || yi == null || xj == null || yj == null || yi === yj) continue;
    const crosses =
      yi > latitude !== yj > latitude && longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

const byName = new Map<string, Place[]>();
for (const place of places)
  byName.set(placeKey(place.name), [...(byName.get(placeKey(place.name)) ?? []), place]);

function findPlace(name: string, context: string) {
  const candidates = byName.get(placeKey(name)) ?? [];
  const where = placeKey(context);
  return (
    candidates.find((place) => !place.regions) ??
    candidates.find((place) => place.regions?.some((word) => where.includes(word))) ??
    null
  );
}

export type HomePlace = {
  name: string;
  center: { latitude: number; longitude: number } | null;
  approx: boolean;
  /** В названии не сказано, Верхнее это селение или Нижнее: точка посередине, приблизительная. */
  ambiguous: boolean;
  /** Подпись точки, если сёла не «Верхний и Нижний». */
  ambiguousNote?: string;
  /** Название в источнике, если на карте селение стоит под другим названием («Стыр Мизур» → Верхний Мизур). */
  sourceName?: string;
  /** Сёла, между которыми стоит неясная точка. */
  candidates?: string[];
};

/**
 * Одна запись home_villages → отдельные селения: «Брут, Даргавс, Хумалаг», «Луар (Алагирское ущелье) → Тли»,
 * «Верхний и Нижний Сба», «Тли (Мамисонское ущелье) — где жили Суановы». Скобки и пояснения после тире
 * не входят в название, но вместе с регионом фамилии помогают выбрать одноимённое селение нужного ущелья.
 */
export function splitHomeVillages(raw: string) {
  const notes = [...raw.matchAll(/\(([^)]*)\)/g)].map((match) => match[1] ?? "");
  const tail = raw.match(/\s[—–-]\s(.*)$/)?.[1] ?? "";
  const names = raw
    .replace(/\([^)]*\)/g, " ")
    .split(/\s*(?:→|,|;)\s*/)
    .flatMap((part) => {
      const clean = part
        .split(/\s[—–-]\s/)[0]!
        .replace(/\s+/g, " ")
        .replace(/^(?:позже|ранее)\s+/i, "")
        .trim();
      const pair = clean.match(/^(Верхн\S+)\s+и\s+(Нижн\S+)\s+(.+)$/);
      return pair ? [`${pair[1]} ${pair[3]}`, `${pair[2]} ${pair[3]}`] : clean.split(/\s+и\s+/);
    })
    .map((name) => name.trim())
    .filter(Boolean);
  return {
    names: [...new Map(names.map((name) => [placeKey(name), name])).values()],
    context: [...notes, tail].join(" "),
  };
}

/** Селения записи с координатами (если есть). region — «ущелье / общество» фамилии. */
/**
 * places: селения, записанные в источнике под другим названием, чем в этой таблице
 * (например, «Цымыти» на lostosetia.ru — это «Цмити»): ключ — название из записи, значение — название здесь.
 */
export function homePlaces(
  raw: string,
  region = "",
  places: Readonly<Record<string, string>> = {},
): HomePlace[] {
  const split = splitHomeVillages(raw);
  const { context } = split;
  // «Закинское ущелье (Кесатикау)»: вместо ущелья селение в скобках.
  const names = split.names.flatMap((name) =>
    /ущелье$/i.test(name)
      ? [...raw.matchAll(/\(([^)]*)\)/g)]
          .map((match) => (match[1] ?? "").trim())
          .filter((inner) => byName.has(placeKey(inner)))
      : [name],
  );
  return names.map((name) => {
    let place = findPlace(places[name] ?? name, `${region} ${context}`);
    // «Верхний X» без своей точки: ставим в X и помечаем как приблизительное.
    const upper = name.match(/^Верхн\S+\s+(.+)$/);
    if (!place && upper) {
      const base = findPlace(upper[1]!, `${region} ${context}`);
      if (base) place = { ...base, approx: true };
    }
    const ambiguous = Boolean(place?.ambiguous);
    return {
      name: place?.sameAs ?? name,
      center: place ? { latitude: place.latitude, longitude: place.longitude } : null,
      approx: Boolean(place?.approx) || ambiguous,
      ambiguous,
      ...(place?.ambiguousNote ? { ambiguousNote: place.ambiguousNote } : {}),
      ...(place?.sameAs ? { sourceName: name } : {}),
      ...(place?.candidates ? { candidates: place.candidates } : {}),
    };
  });
}

/** Точка записи home_villages (первое селение с координатами). */
export function villageCenter(raw: string, region = "") {
  return homePlaces(raw, region).find((place) => place.center)?.center ?? null;
}

export const ossetiaFocus: MapFocus = {
  latitude: 42.95,
  longitude: 44.0,
  spanLat: 2.2,
  spanLon: 2.6,
};

export function placeFocus(latitude: number, longitude: number): MapFocus {
  return { latitude, longitude, spanLat: 0.36, spanLon: 0.48 };
}

/** Названия известных селений (для разбора мест в цитатах источников). */
export const knownPlaceNames = () => places.map((place) => place.name);
