// The film's seven stops and its made-up pins. The site never carries the location of a
// real post: these places are real, the posts on them are examples.
export const STOPS = [
  {
    id: "kampus",
    center: [17.0615, 51.1075],
    kind: "meetup",
    head: { face: "18:00", life: 72, replies: 3, photo: "/map/hub-pwr.webp", count: 7 },
    camera: { desktop: { zoom: 15.45, pitch: 58, bearing: -28 }, phone: { zoom: 15.3, pitch: 56, bearing: -24 } },
  },
  {
    id: "bulwar",
    center: [17.0453, 51.1119],
    kind: "meetup",
    head: { face: "20:00", life: 88, replies: 5 },
    camera: { desktop: { zoom: 15.4, pitch: 50, bearing: 62 }, phone: { zoom: 15.25, pitch: 50, bearing: 58 } },
  },
  {
    id: "odra",
    center: [17.0731, 51.1017],
    kind: "post",
    head: { face: "anon", life: 54, replies: 4 },
    camera: { desktop: { zoom: 15.35, pitch: 58, bearing: 118 }, phone: { zoom: 15.25, pitch: 58, bearing: 118 } },
    // The flight here follows the middle of the Odra from the previous stop.
    via: [
      [17.0453, 51.1119], [17.0469, 51.1122], [17.0487, 51.1115], [17.0511, 51.1108], [17.0525, 51.1094],
      [17.0532, 51.108], [17.0543, 51.1073], [17.056, 51.1066], [17.0595, 51.1059], [17.0634, 51.1052],
      [17.0665, 51.1045], [17.0686, 51.1038], [17.0714, 51.1024], [17.0731, 51.1017],
    ],
  },
  {
    id: "wittigowo",
    center: [17.0836, 51.1037],
    kind: "post",
    head: { face: "K", life: 92, replies: 6 },
    camera: { desktop: { zoom: 15.75, pitch: 58, bearing: 292 }, phone: { zoom: 15.6, pitch: 58, bearing: 300 } },
  },
  {
    id: "hala",
    center: [17.0773, 51.1069],
    kind: "meetup",
    head: { face: "19:30", life: 48, replies: 2, count: 6 },
    camera: { desktop: { zoom: 15.4, pitch: 56, bearing: 24 }, phone: { zoom: 15.25, pitch: 56, bearing: 20 } },
  },
  {
    id: "szczytnicki",
    center: [17.079, 51.1115],
    kind: "meetup",
    head: { face: "17:00", life: 64, replies: 4 },
    camera: { desktop: { zoom: 15.35, pitch: 46, bearing: 208 }, phone: { zoom: 15.2, pitch: 46, bearing: 200 } },
  },
  {
    id: "grunwald",
    center: [17.0606, 51.1117],
    kind: "post",
    head: { face: "anon", life: 38, replies: 2, photo: "/map/hub-grunwald.webp", count: 5 },
    camera: { desktop: { zoom: 15.7, pitch: 60, bearing: 148 }, phone: { zoom: 15.55, pitch: 60, bearing: 140 } },
  },
];

export const ME = [17.0619, 51.1072];

// face: a meetup's time, the author's initial, or "anon". life: percent of its time left.
// A stop with a photo and a count is a hub: square means a place, round means one post.
const pin = (lng, lat, kind, face, life, replies, pl, en) => ({
  at: [lng, lat],
  kind,
  face,
  life,
  replies,
  note: pl ? { pl, en } : null,
});
export const PINS = [
  pin(17.0655, 51.1095, "post", "M", 84, 2, "ktoś ma ładowarkę?", "anyone got a charger?"),
  pin(17.0572, 51.1088, "meetup", "16:30", 58, 3, "kawa przed labami?", "coffee before labs?"),
  pin(17.0585, 51.1058, "post", "O", 66, 1, "ktoś na squasha?", "squash anyone?"),
  pin(17.0414, 51.1132, "post", "A", 46, 1, "jogging wzdłuż Odry?", "a run along the Odra?"),
  pin(17.0498, 51.1138, "meetup", "19:00", 90, 4),
  pin(17.0405, 51.1098, "post", "J", 22, 0),
  pin(17.0562, 51.1132, "post", "Z", 70, 1),
  pin(17.0655, 51.1112, "post", "anon", 18, 0),
  pin(17.0838, 51.1138, "post", "E", 40, 0),
  pin(17.0745, 51.1138, "post", "anon", 62, 1),
  pin(17.0795, 51.1042, "meetup", "21:00", 86, 5, "planszówki w akademiku", "board games at the dorm"),
  pin(17.0872, 51.1012, "post", "T", 34, 1),
  pin(17.0802, 51.0999, "post", "D", 68, 2, "pożyczy ktoś kalkulator?", "anyone got a calculator?"),
  pin(17.0591, 51.1076, "post", "W", 60, 1),
  pin(17.045, 51.1136, "post", "B", 48, 0),
  pin(17.0478, 51.111, "meetup", "21:30", 70, 2),
  pin(17.0601, 51.1103, "post", "L", 88, 3),
  pin(17.0819, 51.1031, "post", "R", 42, 1),
  pin(17.0834, 51.105, "meetup", "20:15", 80, 3),
];

const hub = (lng, lat, count, pl, en) => ({ at: [lng, lat], kind: "post", count, note: { pl, en } });
export const HUBS = [
  hub(17.0806, 51.1102, 3, "Ogród Japoński · 3 wpisy", "Japanese Garden · 3 posts"),
  hub(17.0393, 51.1147, 4, "Wyspa Słodowa · 4 wpisy", "Słodowa Island · 4 posts"),
];
