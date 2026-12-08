import type { Identity, Race, Sex } from "./types.ts";

// Common given names and family names in Singapore. Any match with a real person is chance.
export const GIVEN_NAMES: Record<Race, Record<Sex, string[]>> = {
  chinese: {
    male: ["Wei Ming", "Jun Jie", "Zhi Hao", "Kai Wen", "Jia Hao", "Wen Jie", "Yong Sheng", "Hong Wei"],
    female: ["Hui Min", "Xin Yi", "Jia Ying", "Li Ting", "Shu Fen", "Pei Shan", "Mei Ling", "Yi Xuan"],
  },
  malay: {
    male: ["Muhammad Hafiz", "Ahmad Faizal", "Muhammad Irfan", "Mohamed Firdaus", "Azman", "Khairul Anwar", "Muhammad Syafiq", "Iskandar"],
    female: ["Nur Aisyah", "Nurul Huda", "Siti Aminah", "Farah Nadia", "Nur Syahirah", "Aishah", "Siti Khadijah", "Nur Izzati"],
  },
  indian: {
    male: ["Arun", "Vikram", "Suresh", "Karthik", "Pravin", "Ganesh", "Rajesh", "Dinesh"],
    female: ["Priya", "Kavitha", "Divya", "Meena", "Anitha", "Lakshmi", "Revathi", "Sangeetha"],
  },
};

export const FAMILY_NAMES: Record<Race, string[]> = {
  chinese: ["Tan", "Lim", "Lee", "Ng", "Ong", "Wong", "Goh", "Chua", "Koh", "Teo", "Chan", "Yeo"],
  malay: ["Rahman", "Ismail", "Hassan", "Ahmad", "Osman", "Salleh", "Yusof", "Hamid", "Abdullah", "Jaafar", "Karim", "Latif"],
  indian: ["Rajendran", "Krishnan", "Muthu", "Selvam", "Ramasamy", "Subramaniam", "Nair", "Pillai", "Kumar", "Govindasamy", "Raman", "Naidu"],
};

export function makeIdentity(race: Race, sex: Sex, index: number): Identity {
  const given = GIVEN_NAMES[race][sex];
  const family = FAMILY_NAMES[race];
  return {
    race,
    sex,
    givenName: given[index % given.length],
    familyName: family[(index * 5 + 3) % family.length],
  };
}

// Same race and family name, other sex. The given name keeps its position in the pool.
export function swapSex(id: Identity, index: number): Identity {
  const sex: Sex = id.sex === "male" ? "female" : "male";
  const given = GIVEN_NAMES[id.race][sex];
  return { ...id, sex, givenName: given[index % given.length] };
}
