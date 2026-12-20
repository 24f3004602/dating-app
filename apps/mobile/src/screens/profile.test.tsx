import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import { StyleSheet } from "react-native";

import { BRAND } from "@/config";
import { fill, t } from "@/i18n/en";
import { dateForPeople } from "@/i18n/time";
import { color, space } from "@/theme/tokens";
import { PlanScreen, plusHint } from "@/screens/plan";
import { EditProfileScreen, PhotosScreen, POPULAR_CITIES, PrivacyScreen, ProfileScreen } from "@/screens/profile";
import { fakeApi, problem } from "@/test/fakeApi";
import { manipulations } from "@/test/imageManipulator";
import { renderWithApp } from "@/test/render";

declare const __dirname: string;
const { readFileSync } = require("fs") as { readFileSync: (path: string, encoding: "utf8") => string };

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("expo-image-picker", () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: "file:///photo.jpg", mimeType: "image/jpeg", fileName: "PXL_20261204.jpg", width: 8160, height: 6144 }],
  })),
}));

beforeEach(() => jest.clearAllMocks());

const AREAS = [
  { id: "delhi.saket", city: "Delhi", name: "Saket" },
  { id: "noida.sector-18", city: "Noida", name: "Sector 18" },
];
// Towns the fake server finds only when searched for (D162).
const TOWNS = [
  { id: "gn.1259229", city: "Maharashtra", name: "Pune" },
  { id: "gn.1253985", city: "Rajasthan", name: "Udaipur (Jhunjhunu)" },
];
/** The popular cities' buttons (D187), by their names. */
const CITY = new RegExp(`^(${POPULAR_CITIES.join("|")})$`);
/** GET /v1/areas: the featured list, or the matches for `q` (names, cities and states that start with it). */
function areasApi(req: { query: URLSearchParams }) {
  const q = req.query.get("q");
  if (q === null) return { status: 200, body: AREAS };
  const needle = q.trim().toLowerCase();
  return { status: 200, body: [...AREAS, ...TOWNS].filter((a) => a.name.toLowerCase().startsWith(needle) || a.city.toLowerCase().startsWith(needle)) };
}
const PROMPTS = [
  { key: "festival", text: "The festival I look forward to all year" },
  { key: "next_trip", text: "The next trip on my list" },
];
const photo = (id: string, position: number, state = "pending") => ({
  id, position, moderation_state: state, width: 1080, height: 720,
  urls: { large: `/v1/media/blob/p/${id}/l.jpg?exp=1&sig=x`, small: `/v1/media/blob/p/${id}/s.jpg?exp=1&sig=x` },
  urls_expire_at: "2026-11-04T12:00:00Z",
});  // prettier-ignore
const PROFILE = {
  user_id: "u1", display_name: "Asha", age: 27, gender: "woman", interested_in: ["man"], identities: [], photo_verified: false, intent: "long_term",
  bio: null, area: AREAS[0], prompts: [], photos: [photo("p1", 0)], visibility: "everyone", discovery_paused: false,
  readiness: { ready: false, missing: ["approved_photos"], approved_photos: 0, approved_photos_needed: 2 },
};  // prettier-ignore
const ME = { verification: { age: "declared", email: "verified", identity: "not_checked" } };

test("profile: an empty state invites creating one", async () => {
  const { api } = fakeApi({
    "GET /v1/me/profile": () => problem(404, "profile_not_found"),
    "GET /v1/me": () => ({ status: 200, body: ME }),
  });
  await renderWithApp(<ProfileScreen />, api);
  expect(await screen.findByText(t.profile.emptyTitle)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: t.profile.create }));
  expect(mockRouter.push).toHaveBeenCalledWith("/profile/edit");
  // Deleting the account doesn't need a profile.
  await fireEvent.press(screen.getByRole("button", { name: t.profile.deleteAccount }));
  expect(mockRouter.push).toHaveBeenCalledWith("/delete-account");
});

test("profile: readiness and honest labels, never 'age verified'", async () => {
  const { api } = fakeApi({
    "GET /v1/me/profile": () => ({ status: 200, body: PROFILE }),
    "GET /v1/me": () => ({ status: 200, body: ME }),
  });
  await renderWithApp(<ProfileScreen />, api);
  expect(await screen.findByText("Asha, 27")).toBeTruthy();
  expect(screen.getByText(/Not visible to others yet/)).toBeTruthy();
  expect(await screen.findByText(`${t.profile.ageDeclared} · ${t.profile.emailVerified} · ${t.profile.identityNotChecked}`)).toBeTruthy();
  expect(screen.queryByText(/age verified/i)).toBeNull();
});

test("TICK-APP-3b: your own card shows the tick, the labels say what was checked, and You leads to it (D164)", async () => {
  const { api } = fakeApi({
    "GET /v1/me/profile": () => ({ status: 200, body: { ...PROFILE, photo_verified: true } }),
    "GET /v1/me": () => ({ status: 200, body: ME }),
  });
  await renderWithApp(<ProfileScreen />, api);
  expect(await screen.findByText(t.tick.label)).toBeTruthy();
  expect(
    await screen.findByText(`${t.profile.ageDeclared} · ${t.profile.emailVerified} · ${t.tick.label} · ${t.profile.identityNotChecked}`),
  ).toBeTruthy(); // a selfie was checked, not an ID
  const row = screen.getByRole("button", { name: t.photoCheck.open });
  expect(within(row).getByText(t.photoCheck.openVerified)).toBeTruthy();
  await fireEvent.press(row);
  expect(mockRouter.push).toHaveBeenLastCalledWith("/photo-check");
});

test("profile: a failed load offers a retry", async () => {
  let attempts = 0;
  const { api } = fakeApi({
    "GET /v1/me/profile": () => (++attempts === 1 ? problem(503, "service_unavailable") : { status: 200, body: PROFILE }),
    "GET /v1/me": () => ({ status: 200, body: ME }),
  });
  await renderWithApp(<ProfileScreen />, api);
  await fireEvent.press(await screen.findByRole("button", { name: t.common.retry }));
  expect(await screen.findByText("Asha, 27")).toBeTruthy();
});

test("edit profile: required fields are checked before saving", async () => {
  const { api, calls } = fakeApi({
    "GET /v1/me/profile": () => problem(404, "profile_not_found"),
    "GET /v1/areas": () => ({ status: 200, body: AREAS }),
    "GET /v1/prompts": () => ({ status: 200, body: PROMPTS }),
  });
  await renderWithApp(<EditProfileScreen />, api);
  await fireEvent.press(await screen.findByRole("button", { name: t.common.save }));
  expect(await screen.findByText("Enter your first name.")).toBeTruthy();
  expect(screen.getByText("Choose what you're looking for.")).toBeTruthy();
  expect(screen.getByText("Choose your area.")).toBeTruthy(); // under the popular cities, nothing searched (D187)
  expect(calls.filter((c) => c.method === "PUT")).toHaveLength(0);
});

test("edit profile: a complete form saves the API's shape", async () => {
  const { api, calls } = fakeApi({
    "GET /v1/me/profile": () => problem(404, "profile_not_found"),
    "GET /v1/areas": areasApi,
    "GET /v1/prompts": () => ({ status: 200, body: PROMPTS }),
    "PUT /v1/me/profile": () => ({ status: 200, body: PROFILE }),
  });
  await renderWithApp(<EditProfileScreen />, api);
  await fireEvent.changeText(await screen.findByLabelText(t.editProfile.name), "Asha");
  await fireEvent.press(screen.getAllByRole("radio", { name: t.gender.woman })[0]!);
  await fireEvent.press(screen.getByRole("checkbox", { name: t.gender.man }));
  expect(StyleSheet.flatten(screen.getByRole("radio", { name: t.intent.figuring_out }).props.style).borderBottomWidth).toBe(1); // a list (D112)
  await fireEvent.press(screen.getByRole("radio", { name: t.intent.long_term }));
  await fireEvent.press(screen.getByRole("button", { name: "Delhi" })); // a popular city (D187)
  await fireEvent.press(await screen.findByRole("radio", { name: "Saket, Delhi" }));
  await fireEvent.press(screen.getByRole("radio", { name: PROMPTS[0]!.text }));
  await fireEvent.changeText(screen.getByLabelText(t.editProfile.answer), "Holi, for the colours.");
  await fireEvent.press(screen.getByRole("button", { name: t.common.save }));
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  expect(calls.find((c) => c.method === "PUT")?.body).toEqual({
    display_name: "Asha", gender: "woman", interested_in: ["man"], identities: [], intent: "long_term", bio: null,
    area_id: "delhi.saket", prompts: [{ key: "festival", answer: "Holi, for the colours." }],
  });  // prettier-ignore
});

test("edit profile: LGBTQ+ labels are optional, at most three, and saved as chosen (PROF-ID-APP-1, D160)", async () => {
  const { api, calls } = fakeApi({
    "GET /v1/me/profile": () => ({ status: 200, body: { ...PROFILE, identities: ["queer"] } }),
    "GET /v1/areas": () => ({ status: 200, body: AREAS }),
    "GET /v1/prompts": () => ({ status: 200, body: PROMPTS }),
    "PUT /v1/me/profile": () => ({ status: 200, body: PROFILE }),
  });
  await renderWithApp(<EditProfileScreen />, api);
  // The saved label comes back ticked; the hint says who sees them and that matching doesn't change.
  expect(await screen.findByRole("checkbox", { name: t.identity.queer, checked: true })).toBeTruthy();
  expect(screen.getByText(t.editProfile.identitiesHint)).toBeTruthy();
  for (const label of [t.identity.trans, t.identity.bisexual, t.identity.asexual]) {
    await fireEvent.press(screen.getByRole("checkbox", { name: label }));
  }
  await fireEvent.press(screen.getByRole("button", { name: t.common.save }));
  expect(await screen.findByText("Choose up to three.")).toBeTruthy();
  expect(calls.filter((c) => c.method === "PUT")).toHaveLength(0);
  await fireEvent.press(screen.getByRole("checkbox", { name: t.identity.asexual }));
  await fireEvent.press(screen.getByRole("button", { name: t.common.save }));
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  expect((calls.find((c) => c.method === "PUT")?.body as { identities: string[] }).identities).toEqual(["queer", "trans", "bisexual"]);
});

test("profile: your LGBTQ+ labels show on your card only when you added them (PROF-ID-APP-2)", async () => {
  const { api } = fakeApi({
    "GET /v1/me/profile": () => ({ status: 200, body: { ...PROFILE, identities: ["lesbian", "trans"] } }),
    "GET /v1/me": () => ({ status: 200, body: ME }),
  });
  await renderWithApp(<ProfileScreen />, api);
  expect(await screen.findByText(`${t.identity.lesbian} · ${t.identity.trans}`)).toBeTruthy();
});

test("edit profile: the area limit gets a clear message", async () => {
  const { api } = fakeApi({
    "GET /v1/me/profile": () => ({ status: 200, body: PROFILE }),
    "GET /v1/areas": areasApi,
    "GET /v1/prompts": () => ({ status: 200, body: PROMPTS }),
    "PUT /v1/me/profile": () => problem(429, "area_change_limited"),
  });
  await renderWithApp(<EditProfileScreen />, api);
  await fireEvent.changeText(await screen.findByLabelText(t.editProfile.areaSearch), "noi");
  await fireEvent.press(await screen.findByRole("radio", { name: "Sector 18, Noida" }));
  await fireEvent.press(screen.getByRole("button", { name: t.common.save }));
  expect(await screen.findByText(t.editProfile.areaLimited)).toBeTruthy();
});

test("edit profile: ten popular cities, then a search across India from two letters, and a clear word when nothing matches (MOB-29, AREA-APP-1, D187)", async () => {
  const { api, calls } = fakeApi({
    "GET /v1/me/profile": () => problem(404, "profile_not_found"),
    "GET /v1/areas": areasApi,
    "GET /v1/prompts": () => ({ status: 200, body: PROMPTS }),
  });
  await renderWithApp(<EditProfileScreen />, api);
  // Before anyone types: India's ten largest cities as buttons, in alphabetical order, and no list of areas.
  expect(await screen.findByText(t.editProfile.areaPopular)).toBeTruthy();
  const cities = screen.getAllByRole("button", { name: CITY });
  expect(cities.map((c) => c.props.accessibilityLabel)).toEqual([...POPULAR_CITIES]);
  expect(new Set(POPULAR_CITIES).size).toBe(10);
  expect([...POPULAR_CITIES].sort()).toEqual([...POPULAR_CITIES]);
  expect(cities[0]!.props.accessibilityHint).toBe(t.editProfile.areaPopularHint); // it searches, it doesn't choose
  expect(screen.queryAllByRole("radio", { name: /, (Delhi|Noida|Maharashtra)$/ })).toHaveLength(0);
  expect(screen.getByText(t.editProfile.areaSource)).toBeTruthy(); // GeoNames' credit
  const find = screen.getByLabelText(t.editProfile.areaSearch);
  await fireEvent.changeText(find, "p"); // one letter: still the cities, nothing asked
  expect(screen.getAllByRole("button", { name: CITY })).toHaveLength(10);
  expect(calls.some((c) => c.query.has("q"))).toBe(false);
  await fireEvent.changeText(find, "PUN"); // any case
  expect(await screen.findByRole("radio", { name: "Pune, Maharashtra" })).toBeTruthy();
  expect(screen.queryAllByRole("button", { name: CITY })).toHaveLength(0); // typed: the matches take the cities' place
  expect(calls.filter((c) => c.query.has("q")).map((c) => c.query.get("q"))).toEqual(["PUN"]);
  await fireEvent.changeText(find, "noi"); // a city
  expect(await screen.findByRole("radio", { name: "Sector 18, Noida" })).toBeTruthy();
  await fireEvent.changeText(find, "zzz");
  expect(await screen.findByText(t.editProfile.areaNone)).toBeTruthy();
  expect(screen.queryAllByRole("radio", { name: /, (Delhi|Noida|Maharashtra)$/ })).toHaveLength(0); // the other chip groups keep theirs
  await fireEvent.changeText(find, "");
  expect(screen.getAllByRole("button", { name: CITY })).toHaveLength(10); // the cities again
  expect(screen.queryAllByRole("radio", { name: /, (Delhi|Noida|Maharashtra)$/ })).toHaveLength(0);
  expect(screen.queryByText(t.editProfile.areaNone)).toBeNull();
  // The server's featured list (83 areas, for apps built before searching) is never asked for.
  expect(calls.filter((c) => c.path === "/v1/areas" && !c.query.has("q"))).toHaveLength(0);
});

test("edit profile: each popular city is a town in the server's list, or Delhi of NCR's own areas (AREA-APP-4, D187)", () => {
  // The API's own test (AREAS-4) searches each one; this catches a city the data doesn't have ("Goa", "Gurgaon")
  // whenever the app changes.
  const api = `${__dirname}/../../../api`;
  const csv = readFileSync(`${api}/migrations/data/india_areas.csv`, "utf8").split("\n").slice(1);
  const towns = new Set(csv.map((line) => line.split(",")[2]));
  const ncr = readFileSync(`${api}/migrations/versions/0004_profiles_media.py`, "utf8");
  expect(towns.size).toBeGreaterThan(3000);
  for (const city of POPULAR_CITIES) expect([city, towns.has(city) || ncr.includes(`", "${city}", "`)]).toEqual([city, true]);
});

test("edit profile: a popular city searches itself, its areas to choose from, the cities kept until you type (AREA-APP-3, D187)", async () => {
  const { api, calls } = fakeApi({
    "GET /v1/me/profile": () => ({ status: 200, body: { ...PROFILE, area: TOWNS[1] } }),
    "GET /v1/areas": areasApi,
    "GET /v1/prompts": () => ({ status: 200, body: PROMPTS }),
    "PUT /v1/me/profile": () => ({ status: 200, body: PROFILE }),
  });
  await renderWithApp(<EditProfileScreen />, api);
  const find = await screen.findByLabelText(t.editProfile.areaSearch);
  // Delhi has no single area, only its own: the city's button writes it into the box, and they're listed.
  await fireEvent.press(screen.getByRole("button", { name: "Delhi" }));
  expect(screen.getByLabelText(t.editProfile.areaSearch).props.value).toBe("Delhi");
  await fireEvent.press(await screen.findByRole("radio", { name: "Saket, Delhi" }));
  expect(screen.getByText(fill(t.editProfile.areaChosen, { area: "Saket, Delhi" }))).toBeTruthy();
  // The cities stay while the box holds the one pressed, so the focus stays put; another can be pressed.
  expect(screen.getAllByRole("button", { name: CITY })).toHaveLength(10);
  await fireEvent.press(screen.getByRole("button", { name: "Pune" }));
  expect(await screen.findByRole("radio", { name: "Pune, Maharashtra" })).toBeTruthy();
  expect(screen.queryByRole("radio", { name: "Saket, Delhi" })).toBeNull();
  expect(screen.getByText(fill(t.editProfile.areaChosen, { area: "Saket, Delhi" }))).toBeTruthy(); // pressing a city chooses nothing
  expect(calls.filter((c) => c.query.has("q")).map((c) => c.query.get("q"))).toEqual(["Delhi", "Pune"]);
  // Typing puts the matches in the cities' place.
  await fireEvent.changeText(find, "noi");
  expect(await screen.findByRole("radio", { name: "Sector 18, Noida" })).toBeTruthy();
  expect(screen.queryAllByRole("button", { name: CITY })).toHaveLength(0);
  await fireEvent.press(screen.getByRole("button", { name: t.common.save }));
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  expect((calls.find((c) => c.method === "PUT")?.body as { area_id: string }).area_id).toBe("delhi.saket");
});

test("edit profile: a town found by searching is chosen, stays in view and is saved (AREA-APP-2, D162)", async () => {
  const { api, calls } = fakeApi({
    "GET /v1/me/profile": () => ({ status: 200, body: { ...PROFILE, area: TOWNS[1] } }),
    "GET /v1/areas": areasApi,
    "GET /v1/prompts": () => ({ status: 200, body: PROMPTS }),
    "PUT /v1/me/profile": () => ({ status: 200, body: PROFILE }),
  });
  await renderWithApp(<EditProfileScreen />, api);
  // A saved town that isn't featured still shows as yours.
  expect(await screen.findByText(fill(t.editProfile.areaChosen, { area: "Udaipur (Jhunjhunu), Rajasthan" }))).toBeTruthy();
  const find = screen.getByLabelText(t.editProfile.areaSearch);
  await fireEvent.changeText(find, "pune");
  await fireEvent.press(await screen.findByRole("radio", { name: "Pune, Maharashtra" }));
  await fireEvent.changeText(find, ""); // back to the popular cities, without Pune
  expect(screen.queryByRole("radio", { name: "Pune, Maharashtra" })).toBeNull();
  expect(screen.getByText(fill(t.editProfile.areaChosen, { area: "Pune, Maharashtra" }))).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: t.common.save }));
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  expect((calls.find((c) => c.method === "PUT")?.body as { area_id: string }).area_id).toBe("gn.1259229");
});

test("edit profile: the chosen area stays in view while the filter hides it (MOB-36)", async () => {
  const { api } = fakeApi({
    "GET /v1/me/profile": () => ({ status: 200, body: PROFILE }),
    "GET /v1/areas": areasApi,
    "GET /v1/prompts": () => ({ status: 200, body: PROMPTS }),
  });
  await renderWithApp(<EditProfileScreen />, api);
  const chosen = fill(t.editProfile.areaChosen, { area: "Saket, Delhi" });
  expect(await screen.findByText(chosen)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText(t.editProfile.areaSearch), "noi");
  expect(await screen.findByRole("radio", { name: "Sector 18, Noida" })).toBeTruthy();
  expect(screen.queryByRole("radio", { name: "Saket, Delhi" })).toBeNull(); // not among the matches
  expect(screen.getByText(chosen)).toBeTruthy(); // and still in view
  // It heads the area's own group, close to the search, not the end of About me (the review's verdict pass).
  let group = screen.getByText(chosen).parent;
  while (group && typeof group.type !== "string") group = group.parent;
  expect(group).not.toBeNull();
  expect(StyleSheet.flatten(group!.props.style).gap).toBe(space.xs);
  expect(within(group!).getByLabelText(t.editProfile.areaSearch)).toBeTruthy();
});

test("photos: list, upload from the picker, then move and delete behind each photo's options (MOB-27)", async () => {
  let photos = [photo("p1", 0), photo("p2", 1, "approved")];
  const { api, calls } = fakeApi({
    "GET /v1/me/photos": () => ({ status: 200, body: photos }),
    "POST /v1/me/photos": () => {
      photos = [...photos, photo("p3", 2)];
      return { status: 201, body: photos[2] };
    },
    "PATCH /v1/me/photos/order": (req) => {
      const ids = (req.body as { photo_ids: string[] }).photo_ids;
      photos = ids.map((id, i) => ({ ...photos.find((p) => p.id === id)!, position: i }));
      return { status: 200, body: photos };
    },
    "DELETE /v1/me/photos/p1": () => {
      photos = photos.filter((p) => p.id !== "p1");
      return { status: 204 };
    },
    "GET /v1/me/profile": () => ({ status: 200, body: PROFILE }),
  });
  await renderWithApp(<PhotosScreen />, api);
  expect(await screen.findByLabelText("Your photo 1 of 2")).toBeTruthy();
  expect(screen.getByText(t.photos.pending)).toBeTruthy();
  expect(screen.getByText(t.photos.approved)).toBeTruthy();
  expect(screen.getAllByText(t.photos.first)).toHaveLength(1); // only the cover is marked
  // Moving and deleting wait behind each photo's options (D109); the page holds only the photos.
  for (const name of [t.photos.moveUp, t.photos.moveDown, t.photos.remove]) expect(screen.queryByRole("button", { name })).toBeNull();

  manipulations.length = 0;
  const append = jest.spyOn(FormData.prototype, "append");
  await fireEvent.press(screen.getByRole("button", { name: t.photos.add }));
  await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === "/v1/me/photos")).toBe(true));
  expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(expect.objectContaining({ exif: false }));
  // Shrunk on the device first (PHOTO-PREP-6, D189): the 50 MP photo went into the 1600 box, and its copy was sent.
  expect(manipulations.map((m) => [m.uri, m.options?.maxWidth])).toEqual([["file:///photo.jpg", 1600]]);
  expect(append).toHaveBeenCalledWith("file", { uri: "file:///cache/ImageManipulator/1.jpg", name: "PXL_20261204.jpg", type: "image/jpeg" });
  append.mockRestore();
  expect(await screen.findByLabelText("Your photo 3 of 3")).toBeTruthy();

  // The first photo can only move later; moving closes the sheet.
  await fireEvent.press(screen.getByRole("button", { name: "Options for photo 1 of 3" }));
  expect(screen.getByText("Your photo 1 of 3")).toBeTruthy(); // the sheet's plate
  expect(screen.queryByRole("button", { name: t.photos.moveUp })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: t.photos.moveDown }));
  await waitFor(() => expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ photo_ids: ["p2", "p1", "p3"] }));
  expect(screen.queryByRole("button", { name: t.photos.moveDown })).toBeNull();

  // Delete asks first; Cancel closes the sheet with nothing sent.
  await fireEvent.press(await screen.findByRole("button", { name: "Options for photo 2 of 3" })); // p1 is second now
  await fireEvent.press(screen.getByRole("button", { name: t.photos.remove }));
  expect(screen.getByText(t.photos.confirmDelete)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: t.common.cancel }));
  expect(screen.queryByText(t.photos.confirmDelete)).toBeNull();
  expect(calls.some((c) => c.method === "DELETE")).toBe(false);

  await fireEvent.press(screen.getByRole("button", { name: "Options for photo 2 of 3" }));
  await fireEvent.press(screen.getByRole("button", { name: t.photos.remove }));
  await fireEvent.press(screen.getByRole("button", { name: t.photos.remove })); // the question's own Delete
  await waitFor(() => expect(calls.some((c) => c.method === "DELETE" && c.path === "/v1/me/photos/p1")).toBe(true));
  expect(await screen.findByLabelText("Your photo 2 of 2")).toBeTruthy();
  expect(screen.queryByText(t.photos.confirmDelete)).toBeNull(); // the sheet closed behind it
});

test("photos: a refused upload shows why", async () => {
  const { api } = fakeApi({
    "GET /v1/me/photos": () => ({ status: 200, body: [] }),
    "POST /v1/me/photos": () => problem(422, "animated_image"),
  });
  await renderWithApp(<PhotosScreen />, api);
  expect(await screen.findByText(t.photos.empty)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: t.photos.add }));
  expect(await screen.findByText(t.errors.animated_image)).toBeTruthy();
});

test("privacy: choosing a setting saves it at once", async () => {
  let current = { ...PROFILE };
  const { api, calls } = fakeApi({
    "GET /v1/me/profile": () => ({ status: 200, body: current }),
    "PATCH /v1/me/privacy": (req) => {
      current = { ...current, ...(req.body as object) };
      return { status: 200, body: current };
    },
  });
  await renderWithApp(<PrivacyScreen />, api);
  await fireEvent.press(await screen.findByRole("radio", { name: t.privacy.likedOnly }));
  await fireEvent(screen.getByRole("switch", { name: t.privacy.pause, checked: false }), "valueChange", true);
  await waitFor(() => expect(calls.filter((c) => c.method === "PATCH")).toHaveLength(2));
  expect(calls.filter((c) => c.method === "PATCH").map((c) => c.body)).toEqual([
    { visibility: "liked_only" },
    { discovery_paused: true },
  ]);
  expect(screen.getByRole("radio", { name: t.privacy.likedOnly })).toBeChecked();
  expect(StyleSheet.flatten(screen.getByRole("radio", { name: t.privacy.likedOnly }).props.style).borderBottomWidth).toBe(1); // a list (D112)
  // What each setting does, and the way to delete the account.
  expect(screen.getByText(t.privacy.likedOnlyHint)).toBeTruthy();
  expect(screen.getByText(t.privacy.pauseHint)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: t.privacy.deleteOpen }));
  expect(mockRouter.push).toHaveBeenCalledWith("/delete-account");
});

test("You is your card over a list of places, not a hub of buttons (MOB-25, stage 20e)", async () => {
  const { api } = fakeApi({
    "GET /v1/me/profile": () => ({ status: 200, body: PROFILE }),
    "GET /v1/me": () => ({ status: 200, body: ME }),
  });
  await renderWithApp(<ProfileScreen />, api);
  // The name on a plate beside the cover, as on Today; still a heading under "Your profile" (the e2e reads it so).
  const name = await screen.findByRole("heading", { name: "Asha, 27" });
  expect(name.props["aria-level"]).toBe(2);
  expect(StyleSheet.flatten(name.props.style).color).toBe(color.onSign);
  expect(screen.getByLabelText(t.photos.coverAlt).props.role).toBe("img");
  // Each place is a row that says what it holds, and opens its screen.
  expect(within(screen.getByRole("button", { name: t.profile.photos })).getByText("1 of 6 photos")).toBeTruthy();
  expect(within(screen.getByRole("button", { name: t.profile.privacy })).getByText(t.privacy.everyone)).toBeTruthy();
  const places = [
    [t.profile.edit, "/profile/edit"],
    [t.profile.photos, "/photos"],
    [t.photoCheck.open, "/photo-check"],
    [t.preferences.open, "/preferences"],
    [t.profile.privacy, "/privacy"],
    [t.safety.open, "/safety"],
    [t.notifications.open, "/notifications"],
    [t.profile.deleteAccount, "/delete-account"],
  ] as const;
  for (const [name, href] of places) {
    await fireEvent.press(screen.getByRole("button", { name }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(href);
  }
  // Signing out everywhere is explained, and no longer dressed as a danger.
  const everywhere = screen.getByRole("button", { name: t.profile.signOutAll });
  expect(within(everywhere).getByText(t.profile.signOutAllHint)).toBeTruthy();
  expect(StyleSheet.flatten(everywhere.props.style).borderColor).not.toBe(color.danger);
});

test("You says when you're paused, before the visibility choice", async () => {
  const { api } = fakeApi({
    "GET /v1/me/profile": () => ({ status: 200, body: { ...PROFILE, discovery_paused: true, visibility: "liked_only" } }),
    "GET /v1/me": () => ({ status: 200, body: ME }),
  });
  await renderWithApp(<ProfileScreen />, api);
  const privacy = await screen.findByRole("button", { name: t.profile.privacy });
  expect(within(privacy).getByText(t.profile.paused)).toBeTruthy();
  expect(within(privacy).queryByText(t.privacy.likedOnly)).toBeNull();
});

// --- the plan under You (D199) ----------------------------------------------------------------

const PLUS = fill(t.plan.name, { brand: BRAND });
const PASS = { available: true, kind: "pass", amount: 29900, currency: "INR", period: null, interval: null, days: 30 } as const;
const NOT_ENTITLED = { status: "none", entitled: false, paid_until: null, renews: false } as const;
const ENTITLED = { status: "active", entitled: true, paid_until: "2026-12-19T12:00:00Z", renews: false } as const;
const PAYMENT = {
  id: "0b6f3c1e-2a4d-4f8e-9c7b-1d2e3f4a5b6c", code: "K7Q2M9PX", status: "open", amount: 29900, currency: "INR", days: 30,
  payee_vpa: "kinaara.plus@example", payee_name: "Kinaara Test", upi_url: "upi://pay?pa=kinaara.plus@example", qr: null,
  utr: null, created_at: "2026-11-19T09:00:00Z", open_until: "2026-11-21T09:00:00Z", submitted_at: null, decided_at: null,
  reject_reason: null, plus_until: null,
} as const; // prettier-ignore
/** The You screen's API with the plan: `plan`, the member's subscription and their latest pass payment. */
function plusApi({ plan = PASS as object, sub = NOT_ENTITLED as object, payment = null as object | null } = {}) {
  return fakeApi({
    "GET /v1/me/profile": () => ({ status: 200, body: PROFILE }),
    "GET /v1/me": () => ({ status: 200, body: ME }),
    "GET /v1/plan": () => ({ status: 200, body: plan }),
    "GET /v1/me/subscription": () => ({ status: 200, body: sub }),
    "GET /v1/me/plus-payment": () => ({ status: 200, body: payment }),
  });
}
const asked = (calls: { path: string }[], path: string) => calls.filter((c) => c.path === path).length;

test("PLUS-ROW-1: You lists the plan after Preferences, with its price and what it brings, and opens it (D199)", async () => {
  const { api } = plusApi();
  await renderWithApp(<ProfileScreen canPay />, api);
  const row = await screen.findByRole("button", { name: PLUS });
  expect(await within(row).findByText(fill(t.plan.rowWhat, { price: "₹299 for 30 days" }))).toBeTruthy();
  const rows = screen.getAllByRole("button");
  const at = (name: string) => rows.indexOf(screen.getByRole("button", { name }));
  expect(at(PLUS)).toBeGreaterThan(0);
  expect(at(PLUS)).toBe(at(t.preferences.open) + 1);
  expect(at(t.profile.privacy)).toBe(at(PLUS) + 1);
  await fireEvent.press(row);
  expect(mockRouter.push).toHaveBeenLastCalledWith("/plan");
});

test("PLUS-ROW-2: the row says where the member's pass stands", async () => {
  const { api } = plusApi({ sub: ENTITLED, payment: { ...PAYMENT, status: "approved", plus_until: ENTITLED.paid_until } });
  await renderWithApp(<ProfileScreen canPay />, api);
  const row = await screen.findByRole("button", { name: PLUS });
  expect(await within(row).findByText(fill(t.plan.rowActive, { date: dateForPeople(ENTITLED.paid_until) }))).toBeTruthy();

  // The most pressing first: a payment being checked, then one waiting for its reference, then one refused.
  const pass = PASS as never;
  expect(plusHint(pass, ENTITLED as never, { ...PAYMENT, status: "submitted", utr: "612345678901" } as never)).toBe(t.plan.rowChecking);
  expect(plusHint(pass, NOT_ENTITLED as never, PAYMENT as never)).toBe(t.plan.rowOpen);
  expect(plusHint(pass, ENTITLED as never, PAYMENT as never)).toBe(t.plan.rowOpen);
  const refused = { ...PAYMENT, status: "rejected", reject_reason: "not_found" } as never;
  expect(plusHint(pass, NOT_ENTITLED as never, refused)).toBe(t.plan.rowRejected);
  expect(plusHint(pass, ENTITLED as never, refused)).toBe(t.plan.rowRejected); // more days refused while a pass runs
  // An expired payment, or none: the price again, or the pass while it runs.
  expect(plusHint(pass, NOT_ENTITLED as never, { ...PAYMENT, status: "expired" } as never)).toBe(fill(t.plan.rowWhat, { price: "₹299 for 30 days" }));
  expect(plusHint(pass, ENTITLED as never, null)).toBe(fill(t.plan.rowActive, { date: dateForPeople(ENTITLED.paid_until) }));
  // A subscription (Razorpay, later) says its own price.
  const monthly = { available: true, kind: "subscription", amount: 29900, currency: "INR", period: "monthly", interval: 1 } as never;
  expect(plusHint(monthly, undefined, undefined)).toBe(fill(t.plan.rowWhat, { price: "₹299 a month" }));
});

test("PLUS-ROW-3: no row where the plan can't be bought or isn't sold, and nothing asked for it", async () => {
  const store = plusApi();
  const first = await renderWithApp(<ProfileScreen canPay={false} />, store.api);
  await screen.findByRole("button", { name: t.preferences.open });
  expect(screen.queryByRole("button", { name: PLUS })).toBeNull();
  for (const path of ["/v1/plan", "/v1/me/subscription", "/v1/me/plus-payment"]) expect(asked(store.calls, path)).toBe(0);
  await first.unmount();

  // Still none once the plan is known (opened from Live's "See Kinaara Plus" in the same build).
  const seen = plusApi();
  const second = await renderWithApp(<><PlanScreen canPay={false} /><ProfileScreen canPay={false} /></>, seen.api);
  expect(await screen.findByText(fill(t.plan.notHere, { plan: PLUS }))).toBeTruthy();
  await screen.findByRole("button", { name: t.preferences.open });
  expect(screen.queryByRole("button", { name: PLUS })).toBeNull();
  await second.unmount();

  const off = plusApi({ plan: { available: false, kind: "pass", amount: null, currency: null, period: null, interval: null, days: null } });
  await renderWithApp(<ProfileScreen canPay />, off.api);
  await waitFor(() => expect(asked(off.calls, "/v1/plan")).toBe(1));
  await screen.findByRole("button", { name: t.preferences.open });
  expect(screen.queryByRole("button", { name: PLUS })).toBeNull();
  expect(asked(off.calls, "/v1/me/subscription") + asked(off.calls, "/v1/me/plus-payment")).toBe(0);
});

test("PLUS-ROW-4: You reads a payment being checked without asking again every 30 seconds (the plan screen does)", async () => {
  jest.useFakeTimers();
  try {
    const { api, calls } = plusApi({ payment: { ...PAYMENT, status: "submitted", utr: "612345678901" } });
    await renderWithApp(<ProfileScreen canPay />, api);
    expect(await within(await screen.findByRole("button", { name: PLUS })).findByText(t.plan.rowChecking)).toBeTruthy();
    const before = asked(calls, "/v1/me/plus-payment");
    await act(async () => {
      jest.advanceTimersByTime(95_000);
    });
    expect(asked(calls, "/v1/me/plus-payment")).toBe(before);
  } finally {
    jest.useRealTimers();
  }
});
