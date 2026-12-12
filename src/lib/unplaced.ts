import DATA from "@/data/sela-bez-tochki.json";
import type { AbandonedState } from "./abandoned";

/** Село без точки на карте (src/data/sela-bez-tochki.json): есть в источниках, но точного места нет. */
export type UnplacedVillage = {
  id: string;
  village_id: string;
  name: string;
  state: AbandonedState;
  gorge: string;
  society: string;
  families: { n: string; f?: string }[];
  sources: string[];
};

export const UNPLACED = DATA.villages as UnplacedVillage[];
export const unplacedPointId = (village: Pick<UnplacedVillage, "id">) => `bez-tochki:${village.id}`;
